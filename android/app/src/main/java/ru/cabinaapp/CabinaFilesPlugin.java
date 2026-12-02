package ru.cabinaapp;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * Файлы CABINA (js/native.js).
 * write — положить файл во временную папку кэша приложения share/ (её видит только «Поделиться», см. res/xml/file_paths.xml);
 * save — «Сохранить как…» системным окном Android: человек сам выбирает, куда; разрешений на память телефона не нужно;
 * open — открыть файл в другом приложении (PDF, календарь);
 * clear — стереть временную папку (при каждом запуске);
 * fontScale — системный размер шрифта (чтобы выбрать размер текста CABINA).
 * Никуда ничего не отправляет.
 */
@CapacitorPlugin(name = "CabinaFiles")
public class CabinaFilesPlugin extends Plugin {

    private static final long MAX_BYTES = 300L * 1024 * 1024;

    private File dir() {
        return new File(getContext().getCacheDir(), "share");
    }

    // Только простое имя файла внутри share/: имя приходит со страницы
    private File fileFor(String name) {
        if (name == null) return null;
        String clean = name.replaceAll("[\\\\/:*?\"<>|\\x00-\\x1f]", "_").trim();
        if (clean.isEmpty() || clean.equals(".") || clean.equals("..") || clean.length() > 120) return null;
        File f = new File(dir(), clean);
        try {
            File parent = f.getCanonicalFile().getParentFile();
            if (parent == null || !parent.equals(dir().getCanonicalFile())) return null;
        } catch (IOException e) {
            return null;
        }
        return f;
    }

    @PluginMethod
    public void write(PluginCall call) {
        File f = fileFor(call.getString("name"));
        if (f == null) {
            call.reject("bad name");
            return;
        }
        boolean append = Boolean.TRUE.equals(call.getBoolean("append", false));
        try {
            File d = dir();
            if (!d.isDirectory() && !d.mkdirs()) throw new IOException("no dir");
            byte[] bytes = Base64.decode(call.getString("data", ""), Base64.DEFAULT);
            long before = append && f.isFile() ? f.length() : 0;
            if (before + bytes.length > MAX_BYTES) {
                call.reject("too big");
                return;
            }
            try (FileOutputStream out = new FileOutputStream(f, append)) {
                out.write(bytes);
            }
            JSObject ret = new JSObject();
            ret.put("uri", Uri.fromFile(f).toString());
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("write failed");
        }
    }

    // Системный «Размер шрифта» Android (1 — обычный, 1.15, 1.3 … — крупнее): CABINA выбирает по нему свой размер текста
    @PluginMethod
    public void fontScale(PluginCall call) {
        JSObject r = new JSObject();
        r.put("scale", (double) getContext().getResources().getConfiguration().fontScale);
        call.resolve(r);
    }

    @PluginMethod
    public void clear(PluginCall call) {
        File[] list = dir().listFiles();
        if (list != null) {
            for (File f : list) {
                //noinspection ResultOfMethodCallIgnored
                f.delete();
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void save(PluginCall call) {
        File f = fileFor(call.getString("name"));
        if (f == null || !f.isFile()) {
            call.reject("no file");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(call.getString("mime", "application/octet-stream"));
        intent.putExtra(Intent.EXTRA_TITLE, f.getName());
        try {
            startActivityForResult(call, intent, "saved");
        } catch (ActivityNotFoundException e) {
            call.reject("no picker", "UNAVAILABLE");
        }
    }

    @ActivityCallback
    private void saved(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            JSObject ret = new JSObject();
            ret.put("saved", false);
            call.resolve(ret);
            return;
        }
        File f = fileFor(call.getString("name"));
        if (f == null || !f.isFile()) {
            call.reject("no file");
            return;
        }
        try (InputStream in = new FileInputStream(f); OutputStream out = getContext().getContentResolver().openOutputStream(data.getData(), "w")) {
            if (out == null) throw new IOException("no stream");
            byte[] buf = new byte[65536];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            JSObject ret = new JSObject();
            ret.put("saved", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("save failed");
        }
    }

    @PluginMethod
    public void open(PluginCall call) {
        File f = fileFor(call.getString("name"));
        if (f == null || !f.isFile()) {
            call.reject("no file");
            return;
        }
        try {
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, call.getString("mime", "application/octet-stream"));
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(intent);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("no app", "UNAVAILABLE");
        } catch (Exception e) {
            call.reject("open failed");
        }
    }
}
