// scripts/build-apk.mjs
// Compila el frontend Vite + puente nativo Java LAN (Tuya/WLED/OpenBeken) a un APK firmado.
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const localAppData = process.env.LOCALAPPDATA || path.join(process.env.USERPROFILE, 'AppData', 'Local');
const sdkDir = path.join(localAppData, 'Android', 'Sdk');
const buildToolsDir = path.join(sdkDir, 'build-tools', '34.0.0');
const platformJar = path.join(sdkDir, 'platforms', 'android-34', 'android.jar');

const aapt2 = path.join(buildToolsDir, 'aapt2.exe');
const d8 = path.join(buildToolsDir, 'd8.bat');
const zipalign = path.join(buildToolsDir, 'zipalign.exe');
const apksigner = path.join(buildToolsDir, 'apksigner.bat');

for (const req of [platformJar, aapt2, d8, zipalign, apksigner]) {
  if (!fs.existsSync(req)) throw new Error(`Falta herramienta Android SDK: ${req}`);
}

console.log('--- 1. Generando iconos y compilando Vite ---');
execSync('node scripts/generate-icons.mjs', { cwd: rootDir, stdio: 'inherit' });
execSync('npm.cmd run build', { cwd: rootDir, stdio: 'inherit' });

const distDir = path.join(rootDir, 'dist');
const androidBuildDir = path.join(rootDir, 'build', 'android-apk');
const keystoreDir = path.join(rootDir, 'android-src');
const keystorePath = path.join(keystoreDir, 'release.keystore');

if (fs.existsSync(androidBuildDir)) {
  fs.rmSync(androidBuildDir, { recursive: true, force: true });
}
fs.mkdirSync(androidBuildDir, { recursive: true });

console.log('--- 2. Generando recursos y AndroidManifest.xml ---');
const resDir = path.join(androidBuildDir, 'res');
const valuesDir = path.join(resDir, 'values');
fs.mkdirSync(valuesDir, { recursive: true });

fs.writeFileSync(
  path.join(valuesDir, 'strings.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">QuiggLocal v1.0</string>
</resources>`.trim()
);

const iconSrc = path.join(rootDir, 'public', 'pwa-512x512.png');
for (const mDir of ['mipmap-mdpi', 'mipmap-hdpi', 'mipmap-xhdpi', 'mipmap-xxhdpi', 'mipmap-xxxhdpi']) {
  const target = path.join(resDir, mDir);
  fs.mkdirSync(target, { recursive: true });
  fs.copyFileSync(iconSrc, path.join(target, 'ic_launcher.png'));
}

const manifestPath = path.join(androidBuildDir, 'AndroidManifest.xml');
fs.writeFileSync(
  manifestPath,
  `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="com.quigg.local"
    android:versionCode="1"
    android:versionName="1.0.0">

    <uses-sdk
        android:minSdkVersion="24"
        android:targetSdkVersion="34" />

    <!-- Necesario solo para abrir sockets UDP/TCP hacia 192.168.x.x en la Wi-Fi local (protegido por LocalNetworkGuard) -->
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.ACCESS_WIFI_STATE" />
    <!-- Opcional: solo si el usuario activa Sincronización Musical por micrófono en RAM -->
    <uses-permission android:name="android.permission.RECORD_AUDIO" />

    <application
        android:allowBackup="false"
        android:usesCleartextTraffic="true"
        android:icon="@mipmap/ic_launcher"
        android:label="@string/app_name"
        android:roundIcon="@mipmap/ic_launcher"
        android:supportsRtl="true"
        android:theme="@android:style/Theme.DeviceDefault.NoActionBar">
        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:configChanges="orientation|screenSize|keyboardHidden"
            android:windowSoftInputMode="adjustResize">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>`.trim()
);

console.log('--- 3. Compilando fuentes Java nativas ---');
const javaSrcDir = path.join(rootDir, 'android-src', 'com', 'quigg', 'local');
const javaFiles = fs.readdirSync(javaSrcDir)
  .filter((f) => f.endsWith('.java'))
  .map((f) => `"${path.join(javaSrcDir, f)}"`)
  .join(' ');

const binDir = path.join(androidBuildDir, 'bin');
fs.mkdirSync(binDir, { recursive: true });
execSync(`javac -source 8 -target 8 -cp "${platformJar}" -d "${binDir}" ${javaFiles}`, { stdio: 'inherit' });

console.log('--- 4. Generando Dalvik DEX ---');
const classDir = path.join(binDir, 'com', 'quigg', 'local');
const classFiles = fs.readdirSync(classDir)
  .filter((f) => f.endsWith('.class'))
  .map((f) => `"${path.join(classDir, f)}"`)
  .join(' ');
execSync(`"${d8}" --min-api 24 --output "${binDir}" --lib "${platformJar}" ${classFiles}`, { stdio: 'inherit' });
const dexFile = path.join(binDir, 'classes.dex');

console.log('--- 5. Empaquetando recursos con aapt2 ---');
const compiledResZip = path.join(androidBuildDir, 'res.zip');
execSync(`"${aapt2}" compile --dir "${resDir}" -o "${compiledResZip}"`, { stdio: 'inherit' });
const unalignedApk = path.join(androidBuildDir, 'unaligned.apk');
execSync(`"${aapt2}" link -I "${platformJar}" --manifest "${manifestPath}" -o "${unalignedApk}" "${compiledResZip}"`, { stdio: 'inherit' });

console.log('--- 6. Inyectando classes.dex y assets ---');
execSync(`python "${path.join(__dirname, 'pack-apk.py')}" "${unalignedApk}" "${distDir}" "${dexFile}"`, { stdio: 'inherit' });

console.log('--- 7. Alineando y firmando APK ---');
const alignedApk = path.join(androidBuildDir, 'aligned.apk');
execSync(`"${zipalign}" -v -p 4 "${unalignedApk}" "${alignedApk}"`, { stdio: 'pipe' });

if (!fs.existsSync(keystorePath)) {
  execSync(
    `keytool -genkeypair -v -keystore "${keystorePath}" -alias quigglocal -keyalg RSA -keysize 2048 -validity 10000 -storepass quigg1234 -keypass quigg1234 -dname "CN=QuiggLocal, OU=Privacy, O=Local, L=Madrid, ST=Madrid, C=ES"`,
    { stdio: 'pipe' }
  );
}

const finalApkPath = path.join(rootDir, 'QuiggLocal_v1.0.apk');
execSync(
  `"${apksigner}" sign --ks "${keystorePath}" --ks-pass pass:quigg1234 --out "${finalApkPath}" "${alignedApk}"`,
  { stdio: 'inherit' }
);
fs.copyFileSync(finalApkPath, path.join(rootDir, 'QuiggLocal.apk'));
execSync(`"${apksigner}" verify --verbose "${finalApkPath}"`, { stdio: 'inherit' });

const sizeMb = (fs.statSync(finalApkPath).size / (1024 * 1024)).toFixed(2);
console.log(`✓ APK generado y firmado: ${finalApkPath} (${sizeMb} MB)`);
