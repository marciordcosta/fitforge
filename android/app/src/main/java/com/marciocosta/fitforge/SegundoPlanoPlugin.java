package com.marciocosta.fitforge;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Liga e desliga o serviço que mantém o Improviso tocando em segundo plano (ver SegundoPlanoService). */
@CapacitorPlugin(name = "SegundoPlano")
public class SegundoPlanoPlugin extends Plugin {

    @PluginMethod
    public void iniciar(PluginCall call) {
        // Android 13+: sem a permissão de notificação o serviço roda do mesmo jeito, só não aparece o aviso.
        if (Build.VERSION.SDK_INT >= 33
                && ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
                && getActivity() != null) {
            ActivityCompat.requestPermissions(getActivity(), new String[] {Manifest.permission.POST_NOTIFICATIONS}, 4201);
        }
        Intent i = new Intent(getContext(), SegundoPlanoService.class);
        i.putExtra("titulo", call.getString("titulo", "Improviso"));
        i.putExtra("texto", call.getString("texto", "Tocando"));
        try {
            ContextCompat.startForegroundService(getContext(), i);
            call.resolve();
        } catch (Exception e) {
            call.reject("Não foi possível iniciar o serviço: " + e.getMessage());
        }
    }

    @PluginMethod
    public void parar(PluginCall call) {
        getContext().stopService(new Intent(getContext(), SegundoPlanoService.class));
        call.resolve();
    }
}
