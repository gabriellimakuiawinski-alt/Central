// Depois do "npx cap add android": copia o plugin de alarme, registra no MainActivity,
// adiciona a permissão de criar alarme e a configuração de assinatura (lida de variáveis de ambiente).
import fs from 'node:fs';
import path from 'node:path';

// ícones da Central (gerados de icons/icon-512.png) por cima dos ícones padrão do Capacitor
fs.cpSync('icons', 'android/app/src/main/res', { recursive: true });

const pkg = 'io/github/gabriellimakuiawinski/central';
const javaDir = path.join('android/app/src/main/java', pkg);
fs.copyFileSync('plugin/CentralAlarmPlugin.java', path.join(javaDir, 'CentralAlarmPlugin.java'));

const mainPath = path.join(javaDir, 'MainActivity.java');
fs.writeFileSync(mainPath, `package io.github.gabriellimakuiawinski.central;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(CentralAlarmPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
`);

const manPath = 'android/app/src/main/AndroidManifest.xml';
let man = fs.readFileSync(manPath, 'utf8');
if (!man.includes('SET_ALARM')) man = man.replace('</manifest>', '    <uses-permission android:name="com.android.alarm.permission.SET_ALARM" />\n    <queries>\n        <intent><action android:name="android.intent.action.SET_ALARM" /></intent>\n        <intent><action android:name="android.intent.action.SHOW_ALARMS" /></intent>\n    </queries>\n</manifest>');
// conversa por voz: microfone (o WebView pede a permissão na primeira vez) e acesso ao leitor de voz
if (!man.includes('RECORD_AUDIO')) man = man.replace('</manifest>', '    <uses-permission android:name="android.permission.RECORD_AUDIO" />\n    <uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />\n    <uses-feature android:name="android.hardware.microphone" android:required="false" />\n    <queries>\n        <intent><action android:name="android.intent.action.TTS_SERVICE" /></intent>\n    </queries>\n</manifest>');
fs.writeFileSync(manPath, man);

// versão vinda do workflow (tag v1.2.3 → versionName 1.2.3, versionCode 10203)
const gradlePath = 'android/app/build.gradle';
let g = fs.readFileSync(gradlePath, 'utf8');
const ver = process.env.APP_VERSION || '1.0.0';
const [a, b, c] = ver.split('.').map((n) => parseInt(n, 10) || 0);
g = g.replace(/versionCode \d+/, `versionCode ${a * 10000 + b * 100 + c}`).replace(/versionName "[^"]*"/, `versionName "${ver}"`);
if (!g.includes('signingConfigs {')) {
  g = g.replace(/buildTypes \{/, `signingConfigs {
        release {
            if (System.getenv("ANDROID_KEYSTORE_PATH")) {
                storeFile file(System.getenv("ANDROID_KEYSTORE_PATH"))
                storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias System.getenv("ANDROID_KEY_ALIAS")
                keyPassword System.getenv("ANDROID_KEY_PASSWORD")
            }
        }
    }
    buildTypes {`);
  g = g.replace(/release \{\n(\s+)minifyEnabled false/, (m, sp) => `release {\n${sp}if (System.getenv("ANDROID_KEYSTORE_PATH")) signingConfig signingConfigs.release\n${sp}minifyEnabled false`);
}
fs.writeFileSync(gradlePath, g);

// user agent com a versão (o site usa para pedir atualização quando a versão mínima sobe)
const cfgPath = 'capacitor.config.json';
const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
cfg.android.appendUserAgent = `CentralAndroid/${ver}`;
fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));
console.log('Android preparado: plugin de alarme e voz, permissões, assinatura e versão', ver);
