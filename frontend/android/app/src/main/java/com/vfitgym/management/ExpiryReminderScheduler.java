package com.vfitgym.management;

import android.content.Context;

import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;

import java.util.concurrent.TimeUnit;

final class ExpiryReminderScheduler {
    private static final String DAILY_WORK = "vfit-expiry-reminders-daily";
    private static final String STARTUP_WORK = "vfit-expiry-reminders-startup";

    private ExpiryReminderScheduler() {}

    static void schedule(Context context, boolean runSoon) {
        Constraints constraints = new Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build();
        WorkManager workManager = WorkManager.getInstance(context.getApplicationContext());

        PeriodicWorkRequest daily = new PeriodicWorkRequest.Builder(
                ExpiryReminderWorker.class, 24, TimeUnit.HOURS)
                .setConstraints(constraints)
                .build();
        workManager.enqueueUniquePeriodicWork(DAILY_WORK, ExistingPeriodicWorkPolicy.KEEP, daily);

        if (runSoon) {
            OneTimeWorkRequest startup = new OneTimeWorkRequest.Builder(ExpiryReminderWorker.class)
                    .setConstraints(constraints)
                    .build();
            workManager.enqueueUniqueWork(STARTUP_WORK, ExistingWorkPolicy.KEEP, startup);
        }
    }
}
