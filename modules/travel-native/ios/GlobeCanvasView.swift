import ExpoModulesCore

final class GlobeCanvasView: ExpoView {
  let onCountry = EventDispatcher()
  let onError = EventDispatcher()
  let globe = GlobeSurface()

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
    addSubview(globe)
    globe.onSelect = { [weak self] code in self?.onCountry(["code": code ?? ""]) }
    globe.onError = { [weak self] message in self?.onError(["message": message]) }
  }
  override func layoutSubviews() { super.layoutSubviews(); globe.frame = bounds }
}
