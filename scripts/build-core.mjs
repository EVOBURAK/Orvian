// Orvian Rust çekirdeğini (core/orvian-core) telefon kütüphanelerine derler ve Expo modülüne koyar:
//   Android: modules/orvian-core/android/src/main/jniLibs/<abi>/liborvian_core.so  (arm64-v8a, armeabi-v7a, x86_64)
//   iOS:     modules/orvian-core/ios/lib/liborvian_core.a                         (aarch64-apple-ios, cihaz)
// İkililer depoya girer: EAS derleyicilerinde Rust gerekmez. Çekirdek değişince bu betiği çalıştır, sonra yeni derleme al
// (native kod OTA ile gelmez). iOS kütüphanesi Windows'ta da derlenir (saf Rust, bağlayıcı gerekmez).
// Kullanım: node scripts/build-core.mjs [--android] [--ios]   (bayraksız: ikisi de)
// Gerekenler: Rust (rustup), hedefler: aarch64-linux-android armv7-linux-androideabi x86_64-linux-android aarch64-apple-ios;
// Android için NDK (ANDROID_NDK_HOME ya da Android SDK altındaki en yeni ndk/).
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const crate = path.join(root, 'core', 'orvian-core');
const moduleDir = path.join(root, 'modules', 'orvian-core');
const win = process.platform === 'win32';
const cargo = win ? path.join(os.homedir(), '.cargo', 'bin', 'cargo.exe') : 'cargo';
const flags = process.argv.slice(2);
const wantAndroid = !flags.length || flags.includes('--android');
const wantIos = !flags.length || flags.includes('--ios');
const MIN_SDK = 24; // react-native minSdk
const IOS_TARGET = '15.1';

function build(target, crateType, env = {}) {
  console.log('→ ' + target + ' (' + crateType + ')');
  execFileSync(cargo, ['rustc', '--release', '--lib', '--target', target, '--crate-type', crateType], {
    cwd: crate, stdio: 'inherit', env: { ...process.env, ...env },
  });
  return path.join(crate, 'target', target, 'release');
}
const size = (file) => (statSync(file).size / 1024).toFixed(0) + ' KB';

if (wantAndroid) {
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || (win ? path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk') : path.join(os.homedir(), 'Library', 'Android', 'sdk'));
  const ndk = process.env.ANDROID_NDK_HOME || (() => {
    const dir = path.join(sdk, 'ndk');
    const versions = existsSync(dir) ? readdirSync(dir).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })) : [];
    if (!versions.length) throw new Error('NDK bulunamadı: ' + dir);
    return path.join(dir, versions.at(-1));
  })();
  const host = win ? 'windows-x86_64' : process.platform === 'darwin' ? 'darwin-x86_64' : 'linux-x86_64';
  const bin = path.join(ndk, 'toolchains', 'llvm', 'prebuilt', host, 'bin');
  const abis = [
    ['arm64-v8a', 'aarch64-linux-android', 'aarch64-linux-android'],
    ['armeabi-v7a', 'armv7-linux-androideabi', 'armv7a-linux-androideabi'],
    ['x86_64', 'x86_64-linux-android', 'x86_64-linux-android'],
  ];
  for (const [abi, target, clang] of abis) {
    const linker = path.join(bin, clang + MIN_SDK + '-clang' + (win ? '.cmd' : ''));
    const envName = 'CARGO_TARGET_' + target.toUpperCase().replace(/-/g, '_') + '_LINKER';
    const out = build(target, 'cdylib', { [envName]: linker, CARGO_PROFILE_RELEASE_STRIP: 'symbols' });
    const dest = path.join(moduleDir, 'android', 'src', 'main', 'jniLibs', abi);
    mkdirSync(dest, { recursive: true });
    copyFileSync(path.join(out, 'liborvian_core.so'), path.join(dest, 'liborvian_core.so'));
    console.log('  ' + abi + ': ' + size(path.join(dest, 'liborvian_core.so')));
  }
}

if (wantIos) {
  const out = build('aarch64-apple-ios', 'staticlib', { IPHONEOS_DEPLOYMENT_TARGET: IOS_TARGET });
  const dest = path.join(moduleDir, 'ios', 'lib');
  mkdirSync(dest, { recursive: true });
  copyFileSync(path.join(out, 'liborvian_core.a'), path.join(dest, 'liborvian_core.a'));
  console.log('  ios: ' + size(path.join(dest, 'liborvian_core.a')));
}
