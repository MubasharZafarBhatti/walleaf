/* global __dirname */
const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

function install(root) {
  const base = path.join(root, 'android/app/src/main');
  const code = path.join(base, 'java/com/mubashar/expensetracker');
  for (const [name, folder] of [['Privacy.kt', code], ['WalleafDevice.kt', code],
    ['walleaf_info.xml', path.join(base, 'res/xml')], ['walleaf_widget.xml', path.join(base, 'res/layout')]]) {
    fs.mkdirSync(folder, { recursive: true });
    fs.copyFileSync(path.join(__dirname, 'walleaf', name), path.join(folder, name));
  }
  function insert(file, marker, anchor, replacement) {
    const source = fs.readFileSync(file, 'utf8');
    if (source.includes(marker)) return;
    if (!source.includes(anchor)) throw Error('Missing Android integration point in ' + file);
    fs.writeFileSync(file, source.replace(anchor, replacement));
  }
  insert(path.join(code,'MainApplication.kt'), 'add(WalleafPackage())', 'PackageList(this).packages.apply {',
    'PackageList(this).packages.apply {\n          add(WalleafPackage())');
  insert(path.join(code,'MainActivity.kt'), 'PrivacyGate(this)', 'class MainActivity : ReactActivity() {', `class MainActivity : ReactActivity() {
  private val gate = PrivacyGate(this)
  override fun onStart() { super.onStart(); gate.start() }
  override fun onStop() { gate.stop(); super.onStop() }
  override fun onActivityResult(requestCode: Int, resultCode: Int, data: android.content.Intent?) {
    gate.result(requestCode,resultCode)
    super.onActivityResult(requestCode,resultCode,data)
  }
  override fun onNewIntent(intent: android.content.Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
  }`);
  const manifest = path.join(base, 'AndroidManifest.xml');
  insert(manifest,'|fontScale','android:configChanges="keyboard|','android:configChanges="keyboard|fontScale|');
  insert(manifest,'android.permission.USE_BIOMETRIC','<application ', '<uses-permission android:name="android.permission.USE_BIOMETRIC"/>\n  <application ');
  insert(manifest, '.WalleafWidget', '</application>', `  <activity android:name=".UnlockActivity" android:exported="false" android:theme="@android:style/Theme.Material.NoActionBar"/>
    <receiver android:name=".WalleafWidget" android:exported="false">
      <intent-filter><action android:name="android.appwidget.action.APPWIDGET_UPDATE"/></intent-filter>
      <meta-data android:name="android.appwidget.provider" android:resource="@xml/walleaf_info"/>
    </receiver>
  </application>`);
}

module.exports = config => withDangerousMod(config, ['android', async mod => {
  install(mod.modRequest.projectRoot);
  return mod;
}]);
if (require.main === module) install(process.cwd());
