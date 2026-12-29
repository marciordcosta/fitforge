package com.marciocosta.fitforge;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // O plugin precisa ser registrado antes do super.onCreate.
        registerPlugin(SegundoPlanoPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
