package com.pharmacypro.app;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;

// Fast on-device text reading (Google ML Kit, model bundled in the app, works offline).
@CapacitorPlugin(name = "TextScanner")
public class TextScannerPlugin extends Plugin {
    private TextRecognizer recognizer;

    @PluginMethod
    public void recognize(final PluginCall call) {
        String data = call.getString("image");
        if (data == null) { call.reject("image missing"); return; }
        try {
            byte[] bytes = Base64.decode(data, Base64.DEFAULT);
            Bitmap bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
            if (bmp == null) { call.reject("bad image"); return; }
            if (recognizer == null) recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
            recognizer.process(InputImage.fromBitmap(bmp, 0))
                .addOnSuccessListener(result -> {
                    JSObject o = new JSObject();
                    o.put("text", result.getText());
                    call.resolve(o);
                })
                .addOnFailureListener(e -> call.reject(String.valueOf(e.getMessage())));
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }
}
