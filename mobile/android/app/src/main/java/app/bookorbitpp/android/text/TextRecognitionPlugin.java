package app.bookorbitpp.android.text;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Rect;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import java.util.ArrayList;
import java.util.List;

/**
 * On-device text recognition for camera scans, with ML Kit's bundled Latin model: it ships in the
 * APK, so it works offline from the first scan and on phones without Google Play services.
 */
@CapacitorPlugin(name = "BookOrbitTextRecognition")
public class TextRecognitionPlugin extends Plugin {

    /** The recogniser gains nothing from more pixels than this, and a phone photo would cost a lot of memory. */
    private static final int MAX_SIDE = 2048;
    private static final int MAX_BASE64_LENGTH = 24 * 1024 * 1024;

    private TextRecognizer recognizer;

    @PluginMethod
    public void recognize(PluginCall call) {
        String image = call.getString("image");
        if (image != null && image.startsWith("data:")) image = image.substring(image.indexOf(',') + 1);
        if (image == null || image.isEmpty() || image.length() > MAX_BASE64_LENGTH) {
            call.reject("A JPEG image is required");
            return;
        }
        Bitmap bitmap;
        try {
            bitmap = decode(Base64.decode(image, Base64.DEFAULT));
        } catch (IllegalArgumentException invalid) {
            call.reject("The image must be base64");
            return;
        }
        if (bitmap == null) {
            call.reject("The image could not be read");
            return;
        }
        client()
            .process(InputImage.fromBitmap(bitmap, 0))
            .addOnSuccessListener((text) -> {
                JSObject result = new JSObject();
                result.put("lines", new JSArray(lines(text)));
                call.resolve(result);
            })
            .addOnFailureListener((error) -> call.reject("Text recognition failed", error))
            .addOnCompleteListener((task) -> bitmap.recycle());
    }

    @Override
    protected void handleOnDestroy() {
        if (recognizer != null) recognizer.close();
        recognizer = null;
    }

    private synchronized TextRecognizer client() {
        if (recognizer == null) recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
        return recognizer;
    }

    private static List<String> lines(Text text) {
        List<ReadingOrder.Line> lines = new ArrayList<>();
        for (Text.TextBlock block : text.getTextBlocks()) {
            for (Text.Line line : block.getLines()) {
                Rect box = line.getBoundingBox();
                lines.add(
                    box == null
                        ? ReadingOrder.Line.unplaced(line.getText())
                        : ReadingOrder.Line.at(line.getText(), box.left, box.top, box.right, box.bottom)
                );
            }
        }
        return ReadingOrder.sort(lines);
    }

    private static Bitmap decode(byte[] bytes) {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null;
        int sample = 1;
        while (Math.max(bounds.outWidth, bounds.outHeight) / sample > MAX_SIDE) sample *= 2;
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inSampleSize = sample;
        return BitmapFactory.decodeByteArray(bytes, 0, bytes.length, options);
    }
}
