package ru.cabinaapp;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // свой модуль файлов CABINA (js/native.js) — до запуска страницы
        registerPlugin(CabinaFilesPlugin.class);
        super.onCreate(savedInstanceState);
        // Android сам увеличивает в WebView только буквы — по системному «Размеру шрифта» (textZoom), а рамки, кнопки и строки
        // остаются прежними: время наезжает на часы, кнопки вылезают за окно (фото Никиты 02.12.2026). Поэтому буквы — как есть,
        // а системный размер CABINA берёт сама и включает свой «Крупный» / «Очень крупный» текст (fontScale ниже, js/native.js).
        // fontScale нет в configChanges: сменили размер в настройках — экран создаётся заново, и эта строка срабатывает снова.
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().getSettings().setTextZoom(100);
        }
    }
}
