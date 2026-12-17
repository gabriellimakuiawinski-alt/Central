package io.github.gabriellimakuiawinski.central;

import android.content.Intent;
import android.provider.AlarmClock;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Locale;

/**
 * Plugin da Central: cria alarmes no app Relógio do Android (AlarmClock.ACTION_SET_ALARM)
 * e lê em voz alta as respostas do assistente (speak/stop), porque o WebView não tem speechSynthesis.
 * Chamado pelo site como window.Capacitor.Plugins.CentralAlarm.setAlarm({ hour, minute, label, days, skipUi }).
 * days usa Calendar.SUNDAY = 1 ... SATURDAY = 7. O Android não permite a um app apagar alarmes do Relógio.
 */
@CapacitorPlugin(name = "CentralAlarm")
public class CentralAlarmPlugin extends Plugin {

    private TextToSpeech tts;
    private boolean vozPronta = false;
    private PluginCall falando; // a chamada de speak que ainda está tocando
    private int seq = 0;

    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text", "");
        if (text == null || text.trim().isEmpty()) {
            call.resolve();
            return;
        }
        if (text.length() > 3900) text = text.substring(0, 3900);
        final String fala = text;
        getActivity().runOnUiThread(() -> {
            terminar();
            falando = call;
            if (tts != null && vozPronta) {
                dizer(fala);
                return;
            }
            if (tts != null) tts.shutdown();
            tts = new TextToSpeech(getContext(), status -> {
                if (status != TextToSpeech.SUCCESS) {
                    falhar();
                    return;
                }
                vozPronta = true;
                tts.setLanguage(new Locale("pt", "BR"));
                tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override
                    public void onStart(String id) {}

                    @Override
                    public void onDone(String id) {
                        getActivity().runOnUiThread(() -> { if (id.equals(String.valueOf(seq))) terminar(); });
                    }

                    @Override
                    public void onError(String id) {
                        onDone(id);
                    }
                });
                dizer(fala);
            });
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (tts != null) tts.stop();
            terminar();
            call.resolve();
        });
    }

    private void dizer(String text) {
        HashMap<String, String> params = new HashMap<>();
        params.put(TextToSpeech.Engine.KEY_PARAM_UTTERANCE_ID, String.valueOf(++seq));
        if (tts.speak(text, TextToSpeech.QUEUE_FLUSH, params) == TextToSpeech.ERROR) falhar();
    }

    private void terminar() {
        if (falando != null) falando.resolve();
        falando = null;
    }

    private void falhar() {
        if (falando != null) falando.reject("Voz indisponível");
        falando = null;
    }

    @Override
    protected void handleOnDestroy() {
        if (tts != null) tts.shutdown();
        tts = null;
    }

    @PluginMethod
    public void setAlarm(PluginCall call) {
        Integer hour = call.getInt("hour");
        Integer minute = call.getInt("minute");
        if (hour == null || minute == null || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
            call.reject("Horário inválido");
            return;
        }
        String label = call.getString("label", "Central");
        if (label.length() > 60) label = label.substring(0, 60);
        Intent i = new Intent(AlarmClock.ACTION_SET_ALARM);
        i.putExtra(AlarmClock.EXTRA_HOUR, hour);
        i.putExtra(AlarmClock.EXTRA_MINUTES, minute);
        i.putExtra(AlarmClock.EXTRA_MESSAGE, label);
        i.putExtra(AlarmClock.EXTRA_SKIP_UI, call.getBoolean("skipUi", true));
        JSArray days = call.getArray("days");
        if (days != null && days.length() > 0) {
            ArrayList<Integer> list = new ArrayList<>();
            try {
                for (int k = 0; k < days.length(); k++) {
                    int d = days.getInt(k);
                    if (d >= 1 && d <= 7) list.add(d);
                }
            } catch (Exception e) {
                call.reject("Dias inválidos");
                return;
            }
            if (!list.isEmpty()) i.putExtra(AlarmClock.EXTRA_DAYS, list);
        }
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        if (i.resolveActivity(getContext().getPackageManager()) == null) {
            call.reject("Nenhum app de relógio encontrado neste celular.");
            return;
        }
        getContext().startActivity(i);
        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void showAlarms(PluginCall call) {
        Intent i = new Intent(AlarmClock.ACTION_SHOW_ALARMS);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        if (i.resolveActivity(getContext().getPackageManager()) == null) {
            call.reject("Nenhum app de relógio encontrado neste celular.");
            return;
        }
        getContext().startActivity(i);
        call.resolve();
    }
}
