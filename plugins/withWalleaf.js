/* global __dirname */
const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

// Generate rounded backgrounds and strongly referenced resources for RemoteViews
// from the same palette source as React Native, including for offline updates.
function installWidgetThemes(root, base, code, packageName) {
  const palettes = JSON.parse(fs.readFileSync(path.join(root, 'src/theme/swatches.json'), 'utf8'));
  const shape = fs.readFileSync(path.join(__dirname, 'walleaf/week_background.xml'), 'utf8');
  const rows = Object.entries(palettes).map(([name, palette]) => {
    const [, surface, primary, text, muted, border, , secondary] = palette;
    const resource = 'widget_' + name.toLowerCase();
    fs.writeFileSync(path.join(base, 'res/drawable', resource + '.xml'), shape.replace('#FDFEFB', surface));
    const paints = [primary, text, muted, border, secondary].map(hex => '0xff' + hex.slice(1) + '.toInt()');
    return '    "' + name + '" to WidgetTheme(R.drawable.' + resource + ', ' + paints.join(', ') + ')';
  });
  fs.writeFileSync(path.join(code, 'WidgetTheme.kt'), `package ${packageName}

import android.content.Context

data class WidgetTheme(val surface: Int, val primary: Int, val text: Int, val muted: Int, val border: Int, val secondary: Int)
private val themes = mapOf(
${rows.join(',\n')}
)
fun Context.widgetTheme(): WidgetTheme {
    val name = getSharedPreferences("walleaf_device", Context.MODE_PRIVATE).getString("theme", "Sage")
    return themes[name] ?: themes.getValue("Sage")
}
`);
}

function install(root, packageName = 'com.mubashar.expensetracker') {
  const base = path.join(root, 'android/app/src/main');
  const code = path.join(base, 'java', ...packageName.split('.'));
  for (const [name, folder] of [['Privacy.kt', code], ['WalleafDevice.kt', code],
    ['WeekWidget.kt', code], ['ThemeWave.kt', code],
    ['LauncherShortcuts.kt', code],
    ['shortcut_add.xml', path.join(base, 'res/drawable')],
    ['shortcut_split.xml', path.join(base, 'res/drawable')],
    ['shortcut_people.xml', path.join(base, 'res/drawable')],
    ['week_info.xml', path.join(base, 'res/xml')],
    ['week_widget.xml', path.join(base, 'res/layout')],
    ['week_day.xml', path.join(base, 'res/layout')],
    ['week_background.xml', path.join(base, 'res/drawable')],
    ['week_preview.xml', path.join(base, 'res/drawable')],
    ['week_strings.xml', path.join(base, 'res/values')]]) {
    fs.mkdirSync(folder, { recursive: true });
    const source = fs.readFileSync(path.join(__dirname, 'walleaf', name), 'utf8');
    fs.writeFileSync(path.join(folder, name), source.replace(/^package com\.mubashar\.expensetracker\b/, 'package ' + packageName));
  }
  installWidgetThemes(root, base, code, packageName);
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
  // Incremental prebuilds keep previously generated receivers and resources.
  const previous = fs.readFileSync(manifest, 'utf8');
  const updated = previous.replace(
    /\s*<receiver\b[^>]*android:name="\.WalleafWidget"[^>]*>[\s\S]*?<\/receiver>/g, '');
  if (updated !== previous) fs.writeFileSync(manifest, updated);
  fs.rmSync(path.join(base, 'res/xml/walleaf_info.xml'), { force: true });
  fs.rmSync(path.join(base, 'res/layout/walleaf_widget.xml'), { force: true });
  insert(manifest,'|fontScale','android:configChanges="keyboard|','android:configChanges="keyboard|fontScale|');
  insert(manifest,'android.permission.USE_BIOMETRIC','<application ', '<uses-permission android:name="android.permission.USE_BIOMETRIC"/>\n  <application ');
  insert(manifest, '.UnlockActivity', '</application>', `  <activity android:name=".UnlockActivity" android:exported="false" android:theme="@android:style/Theme.Material.NoActionBar"/>
  </application>`);
  insert(manifest, '.WeekWidget', '</application>', `  <receiver android:name=".WeekWidget" android:label="@string/week_title" android:exported="false">
      <intent-filter><action android:name="android.appwidget.action.APPWIDGET_UPDATE"/></intent-filter>
      <meta-data android:name="android.appwidget.provider" android:resource="@xml/week_info"/>
    </receiver>
  </application>`);
}

module.exports = config => withDangerousMod(config, ['android', async mod => {
  install(mod.modRequest.projectRoot, mod.android.package);
  return mod;
}]);
if (require.main === module) install(process.cwd());
