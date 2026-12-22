package com.pharmacypro.app;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;

// Saves a file straight into the phone's public storage: Documents/PharmacyPro (PDF) or Pictures/PharmacyPro (PNG).
@CapacitorPlugin(name = "FileSaver")
public class FileSaverPlugin extends Plugin {
    @PluginMethod
    public void save(PluginCall call) {
        String name = call.getString("name");
        String mime = call.getString("mime", "application/octet-stream");
        String data = call.getString("data");
        String folder = call.getString("folder", "Documents");
        if (name == null || data == null) { call.reject("name/data missing"); return; }
        boolean pictures = "Pictures".equals(folder);
        String dirName = pictures ? Environment.DIRECTORY_PICTURES : Environment.DIRECTORY_DOCUMENTS;
        String sub = "PharmacyPro";
        try {
            byte[] bytes = Base64.decode(data, Base64.DEFAULT);
            if (Build.VERSION.SDK_INT >= 29) {
                ContentResolver r = getContext().getContentResolver();
                ContentValues v = new ContentValues();
                v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                v.put(MediaStore.MediaColumns.RELATIVE_PATH, dirName + "/" + sub);
                v.put(MediaStore.MediaColumns.IS_PENDING, 1);
                Uri collection = pictures
                    ? MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
                    : MediaStore.Files.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
                Uri uri = r.insert(collection, v);
                if (uri == null) throw new IOException("MediaStore insert failed");
                OutputStream os = r.openOutputStream(uri);
                if (os == null) throw new IOException("cannot open output");
                try { os.write(bytes); } finally { os.close(); }
                ContentValues done = new ContentValues();
                done.put(MediaStore.MediaColumns.IS_PENDING, 0);
                r.update(uri, done, null, null);
            } else {
                File dir = new File(Environment.getExternalStoragePublicDirectory(dirName), sub);
                if (!dir.exists() && !dir.mkdirs()) throw new IOException("cannot create folder");
                File f = new File(dir, name);
                FileOutputStream os = new FileOutputStream(f);
                try { os.write(bytes); } finally { os.close(); }
                MediaScannerConnection.scanFile(getContext(), new String[] { f.getAbsolutePath() }, new String[] { mime }, null);
            }
            JSObject ret = new JSObject();
            ret.put("path", dirName + "/" + sub + "/" + name);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }
}
