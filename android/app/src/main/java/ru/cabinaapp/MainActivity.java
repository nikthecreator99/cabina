package ru.cabinaapp;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // свой модуль файлов CABINA (js/native.js) — до запуска страницы
        registerPlugin(CabinaFilesPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
