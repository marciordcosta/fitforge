package com.marciocosta.fitforge;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

/**
 * Serviço em primeiro plano que mantém o app vivo (e a CPU acordada) enquanto o Improviso toca, para o som continuar
 * com a tela bloqueada ou com outro app na frente. Aparece como uma notificação "tocando".
 */
public class SegundoPlanoService extends Service {
    private static final String CANAL = "fitforge_musica";
    private static final int ID_NOTIFICACAO = 4201;
    private PowerManager.WakeLock bloqueio;

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String titulo = intent != null && intent.getStringExtra("titulo") != null ? intent.getStringExtra("titulo") : "Improviso";
        String texto = intent != null && intent.getStringExtra("texto") != null ? intent.getStringExtra("texto") : "Tocando";

        NotificationManager gerente = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && gerente != null) {
            NotificationChannel canal = new NotificationChannel(CANAL, "Música tocando", NotificationManager.IMPORTANCE_LOW);
            canal.setShowBadge(false);
            gerente.createNotificationChannel(canal);
        }

        Intent abrir = new Intent(this, MainActivity.class);
        abrir.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flagsPendente = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0);
        PendingIntent toque = PendingIntent.getActivity(this, 0, abrir, flagsPendente);

        Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O ? new Notification.Builder(this, CANAL) : new Notification.Builder(this);
        b.setContentTitle(titulo).setContentText(texto).setSmallIcon(android.R.drawable.ic_media_play).setOngoing(true).setContentIntent(toque);
        Notification notificacao = b.build();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(ID_NOTIFICACAO, notificacao, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        } else {
            startForeground(ID_NOTIFICACAO, notificacao);
        }

        if (bloqueio == null) {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                bloqueio = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "fitforge:musica");
                bloqueio.setReferenceCounted(false);
                bloqueio.acquire(6 * 60 * 60 * 1000L); // no máximo 6 h, por segurança
            }
        }
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        if (bloqueio != null && bloqueio.isHeld()) bloqueio.release();
        bloqueio = null;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
