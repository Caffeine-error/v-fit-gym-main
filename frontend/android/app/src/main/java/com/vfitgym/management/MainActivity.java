package com.vfitgym.management;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(android.os.Bundle savedInstanceState) {
        registerPlugin(TabletMessagingPlugin.class);
        super.onCreate(savedInstanceState);
        ExpiryReminderScheduler.schedule(this, true);
    }
}
