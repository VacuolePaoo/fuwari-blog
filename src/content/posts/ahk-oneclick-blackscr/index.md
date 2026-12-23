---
title: "使用AutoHotKey编写一键黑屏脚本"
published: 2026-12-12
description: ""
image: ""
tags: ["AutoHotKey","脚本"]
category: "技术"
katex: false
extraNote: ""
lang: ""
---

## 安装AutoHotkey

下载并安装 AutoHotkey v1.1：

[AutoHotkey 官方下载页面](https://www.autohotkey.com/)

## 创建脚本

1. 在桌面空白处右键。
2. 选择「新建」→「AutoHotkey Script」。
3. 命名为 `BlackScreen.ahk`。
4. 右键文件，选择「Edit Script」。
5. 删除原有内容，粘贴下方代码。
6. 保存文件。

```
#SingleInstance Force
#NoEnv
Menu Tray, Icon, shell32.dll, 266

BlackScreen := false

; 双击右 Ctrl
~RControl::
    if (A_PriorHotkey = "~RControl" && A_TimeSincePriorHotkey < 300)
    {
        if (BlackScreen)
            Gosub, CloseBlackScreen
        else
            Gosub, ShowBlackScreen
    }
Return

ShowBlackScreen:
    if (BlackScreen)
        Return

    BlackScreen := true

    ; 隐藏鼠标
    while (DllCall("ShowCursor", "Int", 0) >= 0)
    {
    }

    Gui, Black:New, +AlwaysOnTop
    Gui, Black:Color, 000000
    Gw := A_ScreenWidth + 100
    Gh := A_ScreenHeight + 100
    Gui, Black:Show, x-50 y-50 w%Gw% h%Gh%, Black Screen
Return

CloseBlackScreen:
    if (!BlackScreen)
        Return

    BlackScreen := false

    ; 恢复鼠标
    while (DllCall("ShowCursor", "Int", 1) < 0)
    {
    }

    Gui, Black:Destroy
Return

BlackGuiEscape:
BlackGuiClose:
    Gosub, CloseBlackScreen
Return
```

## 运行脚本

双击 `BlackScreen.ahk` 即可运行。

运行后，任务栏右下角会出现 AutoHotkey 图标，表示脚本正在后台运行。

## 使用方法

|操作|效果|
|---|---|
|双击右 Ctrl|开启黑屏|
|再次双击右 Ctrl|关闭黑屏|
|按 Esc|关闭黑屏|

双击间隔默认是 300 毫秒，可以在代码中修改：

```
A_TimeSincePriorHotkey < 300
```

## 设置开机自启动

按 `Win + R`，输入：

```
shell:startup
```

把 `BlackScreen.ahk` 的快捷方式放进去即可。

以后开机就会自动启动这个黑屏快捷键脚本。