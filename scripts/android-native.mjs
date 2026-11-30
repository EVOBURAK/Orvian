import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { delimiter, join } from 'node:path';

const require = createRequire(import.meta.url);
const args = process.argv.slice(2);
const env = { ...process.env };
const isWindows = process.platform === 'win32';
const executable = isWindows ? 'java.exe' : 'java';

const installedJdk = isWindows && env.LOCALAPPDATA
  ? join(env.LOCALAPPDATA, 'Roamly', 'Toolchains', 'jdk-25')
  : undefined;
const managedJdk = installedJdk && existsSync(join(installedJdk, 'bin', executable)) ? installedJdk : undefined;
const javaHome = env.ROAMLY_JAVA_HOME || managedJdk || env.JAVA_HOME;
const java = javaHome ? join(javaHome, 'bin', executable) : executable;
const version = spawnSync(java, ['-version'], { encoding: 'utf8' });
const output = (version.stderr ?? '') + (version.stdout ?? '');
const major = Number(output.match(/\bversion\s+"(\d+)/)?.[1]);

if (version.status !== 0 || !major) {
  console.error('Java bulunamadı. JDK 25 LTS kur ve JAVA_HOME ile JDK klasörünü göster.');
  process.exit(1);
}
if (major < 17 || major > 26) {
  console.error('Expo SDK 58’in Gradle 9.4.1 derleyicisi Java ' + major + ' ile çalışmaz. JDK 25 LTS kullan.');
  process.exit(1);
}
if (javaHome) {
  env.JAVA_HOME = javaHome;
  env.PATH = join(javaHome, 'bin') + delimiter + (env.PATH ?? '');
}
if (isWindows && !env.ANDROID_HOME && !env.ANDROID_SDK_ROOT && env.LOCALAPPDATA) {
  const sdk = join(env.LOCALAPPDATA, 'Android', 'Sdk');
  if (existsSync(join(sdk, 'platform-tools'))) env.ANDROID_HOME = sdk;
}

console.log(output.trim());
if (args.length === 1 && args[0] === '--jdk-info') process.exit(0);

const result = spawnSync(process.execPath, [require.resolve('expo/bin/cli'), 'run:android', ...args], { env, stdio: 'inherit' });
if (result.error) console.error(result.error.message);
process.exitCode = result.status ?? 1;
