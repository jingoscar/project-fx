import SceneKit
import UIKit
import os

private struct GlobeAssets: Decodable, Sendable {
  struct Mesh: Decodable, Sendable {
    let code: String
    let vertices: [Float]
    let indices: [UInt32]
    let border: [Float]
  }
  struct Pin: Decodable, Sendable { let code: String; let point: [Float] }
  let version: Int
  let meshes: [Mesh]
  let pins: [Pin]
}

private enum GlobeFailure: Error { case missingAsset, invalidAsset, invalidState }
private actor GlobeStore {
  static let shared = GlobeStore()
  private var assets: GlobeAssets?
  func load(_ url: URL) throws -> GlobeAssets {
    if let assets { return assets }
    let decoded = try JSONDecoder().decode(GlobeAssets.self, from: Data(contentsOf: url))
    guard decoded.version == 1, decoded.meshes.count <= 300,
      decoded.meshes.allSatisfy({ mesh in
        mesh.vertices.count % 3 == 0 && mesh.border.count % 6 == 0 && mesh.indices.count % 3 == 0 &&
        mesh.vertices.allSatisfy({ $0.isFinite && abs($0) <= 1.001 }) &&
        mesh.border.allSatisfy({ $0.isFinite && abs($0) <= 1.001 }) &&
        mesh.indices.allSatisfy({ Int($0) < mesh.vertices.count / 3 })
      }), decoded.pins.allSatisfy({ $0.point.count == 3 && $0.point.allSatisfy({ $0.isFinite && abs($0) <= 1.001 }) })
    else { throw GlobeFailure.invalidAsset }
    assets = decoded
    return decoded
  }
}

final class GlobeSurface: UIView, UIGestureRecognizerDelegate {
  var onSelect: ((String?) -> Void)?
  var onError: ((String) -> Void)?
  var reducedMotion = false
  var interactive = false { didSet { pan.isEnabled = interactive; pinch.isEnabled = interactive; tap.isEnabled = interactive } }
  var paused = false { didSet { updatePlayback() } }
  private let canvas = SCNView()
  private let earth = SCNNode()
  private let camera = SCNNode()
  private let spinner = UIActivityIndicatorView(style: .medium)
  private var loading: Task<Void, Never>?
  private var fillNodes: [String: SCNNode] = [:]
  private var borderNodes: [String: SCNNode] = [:]
  private var pinNodes: [String: SCNNode] = [:]
  private var fullBorders: [String: SCNGeometry] = [:]
  private var dashedBorders: [String: SCNGeometry] = [:]
  private var state = State(visited: [:], planned: [], selected: nil)
  private var focusJSON = ""
  private var longitude = 0.0, latitude = 20.0, zoom = 1.0, pinchZoom = 1.0
  private var observers: [NSObjectProtocol] = []
  private lazy var pan = UIPanGestureRecognizer(target: self, action: #selector(rotate(_:)))
  private lazy var pinch = UIPinchGestureRecognizer(target: self, action: #selector(magnify(_:)))
  private lazy var tap = UITapGestureRecognizer(target: self, action: #selector(selectCountry(_:)))
  private static let logger = Logger(subsystem: "com.jwgconsulting.pouchy", category: "Globe")
  private struct State: Decodable { let visited: [String: String]; let planned: [String]; let selected: String? }
  private struct Focus: Decodable { let longitude: Double; let latitude: Double; let zoom: Double }

  override init(frame: CGRect) {
    super.init(frame: frame)
    let scene = SCNScene()
    canvas.scene = scene
    canvas.backgroundColor = .clear
    canvas.isOpaque = false
    canvas.antialiasingMode = .multisampling4X
    canvas.preferredFramesPerSecond = 60
    canvas.rendersContinuously = false
    canvas.accessibilityElementsHidden = true
    camera.camera = SCNCamera()
    camera.camera?.usesOrthographicProjection = true
    camera.camera?.zNear = 0.01
    camera.camera?.zFar = 50
    camera.position = SCNVector3(0, 0, 20)
    scene.rootNode.addChildNode(camera)
    canvas.pointOfView = camera
    scene.rootNode.addChildNode(earth)
    let ocean = SCNSphere(radius: 1)
    ocean.segmentCount = 192
    let water = material(UIColor(red: 0.045, green: 0.12, blue: 0.22, alpha: 1))
    water.lightingModel = .blinn
    water.specular.contents = UIColor(white: 0.16, alpha: 1)
    water.shininess = 22
    ocean.firstMaterial = water
    let oceanNode = SCNNode(geometry: ocean)
    oceanNode.categoryBitMask = 1
    earth.addChildNode(oceanNode)
    // Atmosphere in two additive layers that meet at the limb: a haze over land and sea that thickens at grazing
    // angles, then a wide halo that thins into space. Neither layer is hit-tested (category 8).
    func atmosphere(radius: CGFloat, cull: SCNCullMode, shader: String) {
      let shell = SCNSphere(radius: radius)
      shell.segmentCount = 96
      let glow = SCNMaterial()
      glow.lightingModel = .constant
      glow.cullMode = cull
      glow.blendMode = .add
      glow.writesToDepthBuffer = false
      glow.shaderModifiers = [.fragment: shader]
      shell.firstMaterial = glow
      let node = SCNNode(geometry: shell)
      node.categoryBitMask = 8
      earth.addChildNode(node)
    }
    atmosphere(radius: 1.012, cull: .back, shader: """
      float facing = clamp(dot(normalize(_surface.normal), normalize(_surface.view)), 0.0, 1.0);
      _output.color = float4(0.4, 0.62, 1.0, 1.0) * pow(1.0 - facing, 3.0) * 0.22;
      """)
    // 0.48 is where this 1.14 shell's back face lines up with Earth's edge; the halo is faintest farthest out.
    atmosphere(radius: 1.14, cull: .front, shader: """
      float facing = clamp(abs(dot(normalize(_surface.normal), normalize(_surface.view))) / 0.48, 0.0, 1.0);
      float halo = facing * facing * (3.0 - 2.0 * facing);
      _output.color = float4(0.4, 0.62, 1.0, 1.0) * halo * halo * 0.2;
      """)
    let ambient = SCNNode()
    ambient.light = SCNLight(); ambient.light?.type = .ambient; ambient.light?.intensity = 340
    scene.rootNode.addChildNode(ambient)
    let sun = SCNNode()
    sun.light = SCNLight(); sun.light?.type = .directional; sun.light?.intensity = 1150
    sun.position = SCNVector3(-4, 3, 4); sun.look(at: SCNVector3Zero)
    scene.rootNode.addChildNode(sun)
    addSubview(canvas)
    spinner.color = .white
    addSubview(spinner); spinner.startAnimating()
    pan.maximumNumberOfTouches = 1
    pan.delegate = self; pinch.delegate = self
    tap.require(toFail: pan); tap.require(toFail: pinch)
    for gesture in [pan, pinch, tap] { canvas.addGestureRecognizer(gesture); gesture.isEnabled = false }
    for name in [UIApplication.didBecomeActiveNotification, UIApplication.willResignActiveNotification] {
      observers.append(NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
        if name == UIApplication.willResignActiveNotification { self?.canvas.isPlaying = false }
        else { self?.updatePlayback() }
      })
    }
    loading = Task { [weak self] in
      do {
        guard let bundleURL = Bundle(for: GlobeSurface.self).url(forResource: "TravelGlobe", withExtension: "bundle"),
          let bundle = Bundle(url: bundleURL), let url = bundle.url(forResource: "GlobeGeometry", withExtension: "json")
        else { throw GlobeFailure.missingAsset }
        let assets = try await GlobeStore.shared.load(url)
        try Task.checkCancellation()
        guard let self else { return }
        for mesh in assets.meshes {
          let source = SCNGeometrySource(vertices: self.vectors(mesh.vertices, radius: 1.006))
          let normals = SCNGeometrySource(normals: self.vectors(mesh.vertices))
          let geometry = SCNGeometry(sources: [source, normals], elements: [SCNGeometryElement(indices: mesh.indices, primitiveType: .triangles)])
          geometry.firstMaterial = self.material(self.land)
          let node = SCNNode(geometry: geometry)
          node.name = mesh.code; node.categoryBitMask = 2
          self.earth.addChildNode(node)
          if !mesh.code.isEmpty {
            self.fillNodes[mesh.code] = node
            let points = self.vectors(mesh.border, radius: 1.009)
            let full = self.lines(points)
            let dashed = self.lines(stride(from: 0, to: points.count, by: 4).flatMap { Array(points[$0..<min($0 + 2, points.count)]) })
            self.fullBorders[mesh.code] = full; self.dashedBorders[mesh.code] = dashed
            let border = SCNNode(geometry: full)
            border.categoryBitMask = 4
            self.earth.addChildNode(border); self.borderNodes[mesh.code] = border
          }
          await Task.yield()
          try Task.checkCancellation()
        }
        for pin in assets.pins {
          let sphere = SCNSphere(radius: 0.009)
          sphere.segmentCount = 12
          sphere.firstMaterial = self.material(UIColor(white: 0.5, alpha: 1), constant: true)
          let node = SCNNode(geometry: sphere)
          node.position = self.vectors(pin.point, radius: 1.018)[0]
          node.name = pin.code; node.categoryBitMask = 2
          self.earth.addChildNode(node); self.pinNodes[pin.code] = node
        }
        self.applyState(); self.positionCamera(animated: false)
        self.spinner.stopAnimating()
      } catch is CancellationError {
        return
      } catch {
        Self.logger.error("Globe setup failed: \(String(describing: error), privacy: .private)")
        self?.spinner.stopAnimating()
        self?.onError?("The globe could not load. Rebuild the app and reopen Passport.")
      }
    }
  }
  required init?(coder: NSCoder) { fatalError("init(coder:) is not supported") }

  func setState(_ json: String) {
    do {
      guard json.utf8.count < 32_768 else { throw GlobeFailure.invalidState }
      let next = try JSONDecoder().decode(State.self, from: Data(json.utf8))
      guard next.visited.count <= 300, next.planned.count <= 300,
        next.visited.values.allSatisfy({ $0.range(of: "^#[0-9A-Fa-f]{6}$", options: .regularExpression) != nil })
      else { throw GlobeFailure.invalidState }
      state = next; applyState()
    } catch { failInput() }
  }
  func setFocus(_ json: String) {
    guard json != focusJSON else { return }
    do {
      guard json.utf8.count < 1024 else { throw GlobeFailure.invalidState }
      let focus = try JSONDecoder().decode(Focus.self, from: Data(json.utf8))
      guard focus.longitude.isFinite, focus.latitude.isFinite, focus.zoom.isFinite,
        (-180...180).contains(focus.longitude), (-90...90).contains(focus.latitude), (1...8).contains(focus.zoom)
      else { throw GlobeFailure.invalidState }
      focusJSON = json
      longitude = focus.longitude; latitude = focus.latitude; zoom = focus.zoom
      positionCamera(animated: window != nil && !reducedMotion)
    } catch { failInput() }
  }
  private func failInput() {
    Self.logger.error("Rejected invalid globe view properties.")
    onError?("The globe could not update. Please reopen Passport.")
  }
  private func vectors(_ values: [Float], radius: Float = 1) -> [SCNVector3] {
    stride(from: 0, to: values.count, by: 3).map { SCNVector3(values[$0] * radius, values[$0 + 1] * radius, values[$0 + 2] * radius) }
  }
  private func material(_ color: UIColor, constant: Bool = false) -> SCNMaterial {
    let material = SCNMaterial()
    material.diffuse.contents = color
    material.lightingModel = constant ? .constant : .lambert
    material.isDoubleSided = false
    return material
  }
  private func lines(_ points: [SCNVector3]) -> SCNGeometry {
    let geometry = SCNGeometry(sources: [SCNGeometrySource(vertices: points)],
      elements: [SCNGeometryElement(indices: points.indices.map(UInt32.init), primitiveType: .line)])
    geometry.firstMaterial = material(UIColor(white: 0.8, alpha: 0.4), constant: true)
    return geometry
  }
  // Cool slate land sits on the navy sea without competing with visited-country colours.
  private let land = UIColor(red: 0.24, green: 0.27, blue: 0.32, alpha: 1)
  private func color(_ code: String) -> UIColor {
    guard let hex = state.visited[code], let value = UInt32(hex.dropFirst(), radix: 16) else { return land }
    return UIColor(red: CGFloat((value >> 16) & 255) / 255, green: CGFloat((value >> 8) & 255) / 255,
      blue: CGFloat(value & 255) / 255, alpha: 1)
  }
  private func applyState() {
    SCNTransaction.begin(); SCNTransaction.disableActions = true
    for (code, node) in fillNodes { node.geometry?.firstMaterial?.diffuse.contents = color(code) }
    for (code, node) in borderNodes {
      let selected = state.selected == code, planned = state.planned.contains(code) && state.visited[code] == nil
      node.geometry = planned && !selected ? dashedBorders[code] : fullBorders[code]
      node.geometry?.firstMaterial?.diffuse.contents = UIColor(white: 1, alpha: selected || planned ? 1 : 0.14)
    }
    for (code, node) in pinNodes {
      node.geometry?.firstMaterial?.diffuse.contents = state.selected == code || (state.planned.contains(code) && state.visited[code] == nil) ? UIColor.white : color(code)
      node.scale = state.selected == code ? SCNVector3(1.5, 1.5, 1.5) : SCNVector3(1, 1, 1)
    }
    SCNTransaction.commit()
  }
  private func positionCamera(animated: Bool, duration: Double = 0.28) {
    SCNTransaction.begin()
    SCNTransaction.animationDuration = animated ? duration : 0
    SCNTransaction.animationTimingFunction = CAMediaTimingFunction(controlPoints: 0.23, 1, 0.32, 1)
    earth.simdOrientation = simd_quatf(angle: Float(latitude * .pi / 180), axis: SIMD3(1, 0, 0)) *
      simd_quatf(angle: Float(-longitude * .pi / 180), axis: SIMD3(0, 1, 0))
    earth.simdScale = SIMD3(repeating: Float(zoom))
    SCNTransaction.commit()
  }
  private func interruptFocus() {
    let direction = earth.presentation.simdOrientation.inverse.act(SIMD3<Float>(0, 0, 1))
    longitude = Double(atan2(direction.x, direction.z)) * 180 / .pi
    latitude = Double(asin(min(1, max(-1, direction.y)))) * 180 / .pi
    zoom = Double(earth.presentation.simdScale.x)
    positionCamera(animated: false)
  }
  @objc private func rotate(_ gesture: UIPanGestureRecognizer) {
    if gesture.state == .began { interruptFocus() }
    let translation = gesture.translation(in: canvas)
    gesture.setTranslation(.zero, in: canvas)
    let radius = max(1, min(bounds.width, bounds.height) * CGFloat(zoom) / 2.24)
    longitude -= Double(translation.x / radius) * 180 / .pi
    latitude = min(85, max(-85, latitude + Double(translation.y / radius) * 180 / .pi))
    if gesture.state == .ended && !reducedMotion {
      // Project the flick forward (Apple's deceleration projection) so the globe coasts instead of stopping dead.
      let velocity = gesture.velocity(in: canvas)
      let project = { (points: CGFloat) in
        max(-120, min(120, Double(points / radius) * 180 / .pi / 1000 * 0.998 / (1 - 0.998)))
      }
      longitude -= project(velocity.x)
      latitude = min(85, max(-85, latitude + project(velocity.y)))
      longitude = (longitude + 540).truncatingRemainder(dividingBy: 360) - 180
      positionCamera(animated: hypot(velocity.x, velocity.y) > 60, duration: 0.9)
      return
    }
    longitude = (longitude + 540).truncatingRemainder(dividingBy: 360) - 180
    positionCamera(animated: false)
  }
  @objc private func magnify(_ gesture: UIPinchGestureRecognizer) {
    if gesture.state == .began { interruptFocus(); pinchZoom = zoom }
    zoom = min(8, max(1, pinchZoom * Double(gesture.scale)))
    positionCamera(animated: false)
  }
  @objc private func selectCountry(_ gesture: UITapGestureRecognizer) {
    guard gesture.state == .ended else { return }
    let point = gesture.location(in: canvas)
    let nearby = pinNodes.compactMap { code, node -> (String, CGFloat)? in
      let world = node.presentation.worldPosition
      guard world.z > 0 else { return nil }
      let projected = canvas.projectPoint(world)
      let distance = hypot(CGFloat(projected.x) - point.x, CGFloat(projected.y) - point.y)
      return distance <= 14 ? (code, distance) : nil
    }.min { $0.1 < $1.1 }
    if let nearby { onSelect?(nearby.0); return }
    let hit = canvas.hitTest(point, options: [.categoryBitMask: 3, .searchMode: SCNHitTestSearchMode.closest.rawValue]).first
    let code = hit?.node.name
    onSelect?(code?.isEmpty == false ? code : nil)
  }
  func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer) -> Bool {
    (gestureRecognizer === pan && otherGestureRecognizer === pinch) || (gestureRecognizer === pinch && otherGestureRecognizer === pan)
  }
  override func layoutSubviews() {
    super.layoutSubviews()
    canvas.frame = bounds; spinner.center = CGPoint(x: bounds.midX, y: bounds.midY)
    SCNTransaction.begin(); SCNTransaction.disableActions = true
    camera.camera?.orthographicScale = max(1, Double(bounds.height / max(1, bounds.width))) * 1.12
    SCNTransaction.commit()
  }
  override func didMoveToWindow() { super.didMoveToWindow(); updatePlayback() }
  private func updatePlayback() { canvas.isPlaying = !paused && window != nil && UIApplication.shared.applicationState == .active }
  deinit { loading?.cancel(); observers.forEach(NotificationCenter.default.removeObserver) }
}
