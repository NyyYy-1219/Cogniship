# 白噪音音源与许可

本目录下的音频用于番茄钟页面的「白噪背景音」图标栏。当前 5 条音轨平均约 2 分 35 秒，均由 ffmpeg 统一转码为 112 kbps MP3（部分经过裁切、淡入淡出或拼接）。

| 文件 | 名称 | 时长 | 来源 | 许可 |
| --- | --- | --- | --- | --- |
| `white-noise.mp3` | 白噪音 | 3:00 | 本地生成（Python 均匀随机 16-bit PCM + ffmpeg 低通/淡入淡出） | 自主生成，无第三方版权 |
| `rain.mp3` | 长雨声 | 3:00 | [Mixkit · Long rain ambience（#1247）](https://mixkit.co/free-sound-effects/rain/) | [Mixkit Sound Effects Free License](https://mixkit.co/license/#sfxFree) |
| `sea-waves.mp3` | 海浪 | 2:01 | [Mixkit · Sea waves on a rocky shore（#1190）](https://mixkit.co/free-sound-effects/waves/) | [Mixkit Sound Effects Free License](https://mixkit.co/license/#sfxFree) |
| `campfire.mp3` | 篝火 | 2:11 | [Wikimedia Commons · Bones breaking wood fire ice crackling.ogg](https://commons.wikimedia.org/wiki/File:Bones_breaking_wood_fire_ice_crackling.ogg)（1:14）+ [Barbecue.ogg](https://commons.wikimedia.org/wiki/File:Barbecue.ogg)（0:57），拼接并做接缝淡入淡出 | Public Domain（公有领域） |
| `forest.mp3` | 森林风声 | 2:41 | [Mixkit · European forest ambience（#1213）](https://mixkit.co/free-sound-effects/forest/) | [Mixkit Sound Effects Free License](https://mixkit.co/license/#sfxFree) |

- 下载/生成日期：2026-12-22。
- Mixkit 许可允许免费用于个人与商业项目，具体条款以 [Mixkit License](https://mixkit.co/license/#sfxFree) 为准。
- 篝火由两段 Wikimedia Commons 公有领域录音拼接，接缝处做了淡出/淡入；未使用需署名或 ShareAlike 的素材。
- 白噪音为本地生成，不涉及第三方音源；统一做了约 -32 dB 均值的响度平衡，避免与其它音轨差异过大。
