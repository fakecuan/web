// Menyuntikkan jendela MakerWorld (tangkap unduhan 3MF) ke proyek Android Capacitor hasil `npx cap add android`.
// Pemakaian (dari folder aplikasi, mis. android-divalicious-admin): node ../android-makerworld-capture/inject.mjs
// Jalankan SETELAH inject lain yang menulis ulang MainActivity.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const app = path.resolve("android/app/src/main");
const copyDir = (src, dst) => {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    e.isDirectory() ? copyDir(s, d) : fs.copyFileSync(s, d);
  }
};
copyDir(path.join(here, "java"), path.join(app, "java"));

const find = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { const r = find(p); if (r) return r; }
    else if (e.name === "MainActivity.java") return p;
  }
  return null;
};
const mainPath = find(path.join(app, "java"));
if (!mainPath) throw new Error("MainActivity.java tidak ditemukan");
let main = fs.readFileSync(mainPath, "utf8");
const reg = "registerPlugin(com.fakecuan.makerworld.MakerWorldPlugin.class);";
if (!main.includes(reg)) {
  if (/super\.onCreate\(/.test(main)) {
    main = main.replace(/(\n(\s*)super\.onCreate\()/, `\n$2${reg}$1`);
  } else {
    main = main.replace(/extends BridgeActivity\s*\{\s*\}/, `extends BridgeActivity {
    @Override
    public void onCreate(android.os.Bundle savedInstanceState) {
        ${reg}
        super.onCreate(savedInstanceState);
    }
}`);
  }
  if (!main.includes(reg)) throw new Error("Gagal mendaftarkan plugin MakerWorld di MainActivity");
  fs.writeFileSync(mainPath, main);
}

const mfPath = path.join(app, "AndroidManifest.xml");
let mf = fs.readFileSync(mfPath, "utf8");
if (!mf.includes("com.fakecuan.makerworld.MakerWorldActivity")) {
  mf = mf.replace(/<\/application>/, `
        <activity
            android:name="com.fakecuan.makerworld.MakerWorldActivity"
            android:exported="false"
            android:configChanges="orientation|keyboardHidden|keyboard|screenSize|smallestScreenSize|screenLayout|uiMode|locale"
            android:windowSoftInputMode="adjustResize" />
    </application>`);
  fs.writeFileSync(mfPath, mf);
}
console.log("Jendela MakerWorld dipasang di " + path.relative(process.cwd(), mainPath));
