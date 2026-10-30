#!/usr/bin/env node
// Release helper for Xcode uploads.
//   node scripts/release.mjs check      verify versions, signing team, privacy manifest and public config
//   node scripts/release.mjs bump [n]   raise the build number (or set it to n) in the app AND widget together
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const files = { app: 'ios/PocketFX/Info.plist', widget: 'ios/PocketFXWidget/Info.plist' };
const project = 'ios/PocketFX.xcodeproj/project.pbxproj';
const privacy = 'ios/PocketFX/PrivacyInfo.xcprivacy';
const read = path => readFileSync(path, 'utf8');
const plistValue = (text, key) => text.match(new RegExp(`<key>${key}</key>\\s*<string>([^<]*)</string>`))?.[1];
const setPlist = (text, key, value) => text.replace(new RegExp(`(<key>${key}</key>\\s*<string>)[^<]*(</string>)`), `$1${value}$2`);

function versions() {
  return Object.fromEntries(Object.entries(files).map(([name, path]) => {
    const text = read(path);
    return [name, { version: plistValue(text, 'CFBundleShortVersionString'), build: plistValue(text, 'CFBundleVersion') }];
  }));
}
function env() {
  if (!existsSync('.env')) return {};
  return Object.fromEntries(read('.env').split('\n').filter(l => /^[A-Z_]+=/.test(l)).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]));
}

function bump(target) {
  const current = versions();
  const highest = Math.max(...Object.values(current).map(v => Number(v.build) || 0));
  const next = target ? Number(target) : highest + 1;
  if (!Number.isInteger(next) || next < 1) throw new Error(`Build number must be a positive integer, got "${target}".`);
  if (next <= highest && target) console.warn(`Warning: ${next} is not higher than the current build ${highest}; App Store Connect rejects reused build numbers.`);
  for (const path of Object.values(files)) writeFileSync(path, setPlist(read(path), 'CFBundleVersion', String(next)));
  writeFileSync(project, read(project).replace(/CURRENT_PROJECT_VERSION = [^;]+;/g, `CURRENT_PROJECT_VERSION = ${next};`));
  console.log(`Build number set to ${next} for the app and widget.`);
}

function check() {
  const problems = [], notes = [];
  const v = versions();
  if (v.app.version !== v.widget.version) problems.push(`Version mismatch: app ${v.app.version}, widget ${v.widget.version}.`);
  if (v.app.build !== v.widget.build) problems.push(`Build mismatch: app ${v.app.build}, widget ${v.widget.build}. Run: node scripts/release.mjs bump`);
  const config = read('app.config.ts').match(/version: '([^']+)'/)?.[1];
  if (config !== v.app.version) problems.push(`app.config.ts version ${config} differs from Info.plist ${v.app.version}.`);
  const pbx = read(project);
  const teams = [...new Set([...pbx.matchAll(/DEVELOPMENT_TEAM = ([A-Z0-9]+);/g)].map(m => m[1]))];
  if (teams.length !== 1) problems.push(`Expected one signing team, found: ${teams.join(', ') || 'none'}.`);
  const marketing = [...new Set([...pbx.matchAll(/MARKETING_VERSION = ([^;]+);/g)].map(m => m[1]))];
  if (marketing.some(m => m !== v.app.version)) problems.push(`MARKETING_VERSION values ${marketing.join(', ')} differ from ${v.app.version}.`);
  if (/<key>NSPrivacyCollectedDataTypes<\/key>\s*<array\/>/.test(read(privacy))) problems.push('PrivacyInfo.xcprivacy declares no collected data, but sync uploads user data.');
  const e = env();
  for (const key of ['EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY']) if (!e[key]) problems.push(`${key} is empty in .env; sync would be disabled in this build.`);
  if (e.EXPO_PUBLIC_DEV_PRO) notes.push('EXPO_PUBLIC_DEV_PRO is set: harmless in Release builds (they ignore it), but clear it to test real purchases.');
  for (const key of ['EXPO_PUBLIC_PRIVACY_URL', 'EXPO_PUBLIC_SUPPORT_URL']) {
    if (!e[key]) notes.push(`${key} is empty: fine for TestFlight, required before App Store submission (host site/ and set it).`);
    else if (!e[key].startsWith('https://')) problems.push(`${key} must start with https://.`);
  }
  console.log(`PocketFX ${v.app.version} (${v.app.build}) · team ${teams.join(', ')}`);
  notes.forEach(n => console.log(`note: ${n}`));
  problems.forEach(p => console.error(`fail: ${p}`));
  if (problems.length) process.exit(1);
  console.log('Release check passed.');
}

const [command, arg] = process.argv.slice(2);
if (command === 'bump') bump(arg);
else if (command === 'check') check();
else { console.error('Usage: node scripts/release.mjs check | bump [build]'); process.exit(2); }
