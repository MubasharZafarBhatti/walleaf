package com.mubashar.expensetracker

import android.annotation.TargetApi
import android.content.Context
import android.content.Intent
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.drawable.Icon
import android.os.Build

// Public launcher labels and icons never contain account or transaction data.
internal object LauncherShortcuts {
    private data class Action(val id: String, val label: String, val icon: Int)
    private val actions = listOf(
        Action("add", "Add", R.drawable.shortcut_add),
        Action("split", "Split", R.drawable.shortcut_split),
        Action("people", "People", R.drawable.shortcut_people)
    )

    @TargetApi(25)
    private fun build(context: Context, rank: Int, item: Action): ShortcutInfo {
        val launch = Intent(context, MainActivity::class.java).apply {
            setAction(Intent.ACTION_VIEW)
            putExtra("walleaf_shortcut", item.id)
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        return ShortcutInfo.Builder(context, item.id)
            .setShortLabel(item.label)
            .setIcon(Icon.createWithResource(context, item.icon))
            .setRank(rank)
            .setIntent(launch)
            .build()
    }

    fun publish(context: Context) {
        if (Build.VERSION.SDK_INT < 25) return
        val manager = context.getSystemService(ShortcutManager::class.java) ?: return
        val menu = actions.take(manager.maxShortcutCountPerActivity)
        val current = manager.dynamicShortcuts.sortedBy { it.rank }
        if (menu.map { it.id } == current.map { it.id }) return
        manager.setDynamicShortcuts(menu.mapIndexed { index, item -> build(context, index, item) })
    }

    fun pin(context: Context, id: String): Boolean {
        if (Build.VERSION.SDK_INT < 26) return false
        val manager = context.getSystemService(ShortcutManager::class.java) ?: return false
        if (!manager.isRequestPinShortcutSupported) return false
        val rank = actions.indexOfFirst { it.id == id }
        if (rank < 0) return false
        return manager.requestPinShortcut(build(context, rank, actions[rank]), null)
    }
}
