package ao.livrariaadventista.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;

/**
 * O mesmo plugin «Aparelho» do iPhone (AparelhoPlugin.swift), na versão Android.
 *
 * - numeroNoIcone: no Android o número no ícone é o das notificações por ler, que o sistema conta
 *   sozinho; aqui não há nada a fazer.
 * - pushConfigurado: as notificações do Android vêm pelo Firebase, que só existe se o build levou o
 *   google-services.json (segredo GOOGLE_SERVICES_JSON no GitHub, docs/APPS.md). Sem ele, pedir
 *   o registo derrubava o app; o site pergunta primeiro (lib/pushNotifications.js).
 * - podePuxar: o site diz se puxar para baixo é actualizar ou só deslizar (MainActivity.java).
 * - partilharFicheiro: o recibo em PDF para o WhatsApp, o email ou outra aplicação. O WebView do Android não tem a folha de
 *   partilha do navegador nem guarda ficheiros descarregados (lib/enviarFicheiro.js).
 */
@CapacitorPlugin(name = "Aparelho")
public class AparelhoPlugin extends Plugin {

    @PluginMethod
    public void numeroNoIcone(PluginCall call) {
        call.resolve();
    }

    @PluginMethod
    public void pushConfigurado(PluginCall call) {
        // O plugin do google-services gera este recurso; sem o ficheiro, ele não existe.
        int id = getContext().getResources().getIdentifier("google_app_id", "string", getContext().getPackageName());
        JSObject resposta = new JSObject();
        resposta.put("configurado", id != 0);
        call.resolve(resposta);
    }

    /** O site (NativeAppBridge.jsx) diz se o puxar para actualizar pode começar agora. */
    @PluginMethod
    public void podePuxar(PluginCall call) {
        Boolean sim = call.getBoolean("sim", true);
        MainActivity.podePuxar = sim == null || sim;
        call.resolve();
    }

    /** O WhatsApp e o WhatsApp Business, pela ordem em que se procuram. */
    private static final String[] WHATSAPP = { "com.whatsapp", "com.whatsapp.w4b" };

    /**
     * Entrega um ficheiro a outra aplicação. `nome`, `tipo`, `dados` (base64); `por`: «whatsapp» abre-o logo; «email» leva o
     * destinatário e o assunto preenchidos; sem `por`, ou sem o WhatsApp instalado, a folha do sistema.
     */
    @PluginMethod
    public void partilharFicheiro(PluginCall call) {
        String nome = call.getString("nome", "ficheiro");
        String tipo = call.getString("tipo", "application/octet-stream");
        String dados = call.getString("dados", "");
        String por = call.getString("por", "");
        Activity ecra = getActivity();
        if (dados == null || dados.isEmpty() || ecra == null) {
            call.reject("Sem ficheiro para enviar.");
            return;
        }
        Uri ficheiro;
        try {
            ficheiro = guardarParaPartilhar(getContext(), nome, Base64.decode(dados, Base64.DEFAULT));
        } catch (IOException | IllegalArgumentException e) {
            call.reject("Não foi possível preparar o ficheiro.", e);
            return;
        }
        Intent envio = new Intent(Intent.ACTION_SEND)
            .setType(tipo)
            .putExtra(Intent.EXTRA_STREAM, ficheiro)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        envio.setClipData(ClipData.newRawUri(nome, ficheiro));

        if ("whatsapp".equals(por)) {
            String numero = soAlgarismos(call.getString("telefone", ""));
            for (String app : WHATSAPP) {
                Intent directo = new Intent(envio).setPackage(app);
                // O WhatsApp abre logo a conversa deste número; se não a tiver, mostra os contactos.
                if (!numero.isEmpty()) directo.putExtra("jid", numero + "@s.whatsapp.net");
                if (abrir(ecra, directo)) {
                    call.resolve();
                    return;
                }
            }
        } else if ("email".equals(por)) {
            String email = call.getString("email", "");
            if (email != null && !email.isEmpty()) envio.putExtra(Intent.EXTRA_EMAIL, new String[] { email });
            envio.putExtra(Intent.EXTRA_SUBJECT, call.getString("assunto", ""));
            envio.putExtra(Intent.EXTRA_TEXT, call.getString("texto", ""));
        }
        if (abrir(ecra, Intent.createChooser(envio, nome))) call.resolve();
        else call.reject("Este telemóvel não tem aplicação para enviar o ficheiro.");
    }

    private static boolean abrir(Activity ecra, Intent intent) {
        try {
            ecra.startActivity(intent);
            return true;
        } catch (ActivityNotFoundException | SecurityException e) {
            return false;
        }
    }

    /**
     * O ficheiro na cache do app, numa pasta só para isto que se esvazia do que tem mais de um dia: a outra aplicação lê-o já
     * depois de este método acabar, por isso não se pode apagar logo. O nome fica dentro da pasta, sem caminhos.
     */
    private static Uri guardarParaPartilhar(Context contexto, String nome, byte[] bytes) throws IOException {
        File pasta = new File(contexto.getCacheDir(), "partilhar");
        if (!pasta.isDirectory() && !pasta.mkdirs()) throw new IOException("Sem espaço para o ficheiro.");
        long ontem = System.currentTimeMillis() - 24L * 60 * 60 * 1000;
        File[] antigos = pasta.listFiles();
        if (antigos != null) for (File f : antigos) if (f.lastModified() < ontem) f.delete();
        String limpo = nome.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "-").replaceAll("^\\.+", "");
        File ficheiro = new File(pasta, limpo.isEmpty() ? "ficheiro" : limpo);
        try (FileOutputStream saida = new FileOutputStream(ficheiro)) {
            saida.write(bytes);
        }
        return FileProvider.getUriForFile(contexto, contexto.getPackageName() + ".fileprovider", ficheiro);
    }

    /** O número como o WhatsApp o quer: só algarismos e com o indicativo (os de Angola, com 9, ganham o 244). */
    private static String soAlgarismos(String telefone) {
        String n = telefone == null ? "" : telefone.replaceAll("\\D", "");
        if (n.matches("9\\d{8}")) return "244" + n;
        return n.length() >= 11 ? n : "";
    }
}
