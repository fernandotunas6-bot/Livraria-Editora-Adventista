package ao.livrariaadventista.app;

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

/**
 * A leitura da folha do relatório em papel (decisão do dono a 2/12: «a fotografia é lida automaticamente»).
 *
 * O leitor de texto do Google (ML Kit, pelos Google Play Services: o APK cresce pouco e o modelo descarrega-se uma
 * vez, ao instalar; ver o meta-data no AndroidManifest.xml). Lê no telemóvel, sem mandar a fotografia a lado nenhum.
 *
 * ler({ imagem: JPEG em base64, já direita }) devolve as linhas que viu, cada uma com o texto e a caixa na imagem:
 * { largura, altura, blocos: [{ texto, caixa, linhas: [{ texto, caixa, elementos: [{ texto, caixa }] }] }] }.
 * Quem procura os números das caixas é o site (lib/leituraDaFolha.js). Sem os Play Services, ou com o modelo ainda por
 * descarregar, recusa, e o colportor escreve os números a olhar para a fotografia, como antes.
 */
@CapacitorPlugin(name = "LeitorDeTexto")
public class LeitorDeTextoPlugin extends Plugin {

    /** Uma fotografia de 2048 px em JPEG anda pelos 1 a 2 MB; mais do que isto não é uma folha. */
    private static final int MAXIMO_BASE64 = 12_000_000;

    private TextRecognizer leitor;

    @PluginMethod
    public void ler(PluginCall call) {
        String imagem = call.getString("imagem");
        if (imagem == null || imagem.isEmpty()) {
            call.reject("Falta a fotografia.");
            return;
        }
        if (imagem.length() > MAXIMO_BASE64) {
            call.reject("A fotografia é grande demais.");
            return;
        }
        final Bitmap bmp;
        try {
            byte[] bytes = Base64.decode(imagem, Base64.DEFAULT);
            bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
        } catch (IllegalArgumentException | OutOfMemoryError e) {
            call.reject("A fotografia não se consegue abrir.");
            return;
        }
        if (bmp == null) {
            call.reject("A fotografia não se consegue abrir.");
            return;
        }
        try {
            if (leitor == null) leitor = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
        } catch (RuntimeException e) {
            bmp.recycle();
            call.reject("Este telemóvel não tem o leitor de texto.", e);
            return;
        }
        final int largura = bmp.getWidth();
        final int altura = bmp.getHeight();
        leitor.process(InputImage.fromBitmap(bmp, 0))
            .addOnSuccessListener(texto -> {
                bmp.recycle();
                call.resolve(resposta(texto, largura, altura));
            })
            .addOnFailureListener(e -> {
                bmp.recycle();
                call.reject("O leitor não conseguiu ler a folha.", e);
            });
    }

    private static JSObject resposta(Text texto, int largura, int altura) {
        JSArray blocos = new JSArray();
        for (Text.TextBlock b : texto.getTextBlocks()) {
            JSArray linhas = new JSArray();
            for (Text.Line l : b.getLines()) {
                JSArray elementos = new JSArray();
                for (Text.Element e : l.getElements()) {
                    if (e.getBoundingBox() == null) continue;
                    elementos.put(peca(e.getText(), e.getBoundingBox()));
                }
                if (l.getBoundingBox() == null) continue;
                JSObject linha = peca(l.getText(), l.getBoundingBox());
                linha.put("elementos", elementos);
                linhas.put(linha);
            }
            JSObject bloco = new JSObject();
            bloco.put("texto", b.getText());
            if (b.getBoundingBox() != null) bloco.put("caixa", caixa(b.getBoundingBox()));
            bloco.put("linhas", linhas);
            blocos.put(bloco);
        }
        JSObject r = new JSObject();
        r.put("largura", largura);
        r.put("altura", altura);
        r.put("blocos", blocos);
        return r;
    }

    private static JSObject peca(String texto, Rect r) {
        JSObject p = new JSObject();
        p.put("texto", texto);
        p.put("caixa", caixa(r));
        return p;
    }

    private static JSObject caixa(Rect r) {
        JSObject c = new JSObject();
        c.put("x", r.left);
        c.put("y", r.top);
        c.put("w", r.width());
        c.put("h", r.height());
        return c;
    }

    @Override
    protected void handleOnDestroy() {
        if (leitor != null) {
            leitor.close();
            leitor = null;
        }
    }
}
