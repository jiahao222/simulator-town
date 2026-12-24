# -*- coding: utf-8 -*-
"""本地中文语音识别（/transcribe 后端）。

只依赖标准库即可导入；faster_whisper 在首次真正转写时才懒加载。
默认只读取本机已有模型（local_files_only=True，CPU int8），不联网、不下载、
不录制或保存音频。任何输入或识别问题都以 ValueError（简短中文）抛出。
"""

import array
import io
import math
import os
import re
import struct
import sys
import threading
import wave

__all__ = ["transcribe"]

# 16kHz、单声道、16 位 PCM：0.25s ~ 18s
_MIN_SECONDS = 0.25
_MAX_SECONDS = 18.0
_SAMPLE_RATE = 16000
_SAMPLE_WIDTH = 2
_CHANNELS = 1
# 18 秒音频约 576KB，留少量头部/附加块余量
_MAX_BYTES = 18 * _SAMPLE_RATE * _SAMPLE_WIDTH + 64 * 1024

_DEFAULT_MODEL_ID = "Systran/faster-whisper-base"
_MODEL_ENV = "TIDE_WHISPER_MODEL"

# 短词表提示，仅用于同音字/游戏词纠偏，不包含示例指令句
_PROMPT_WORDS = (
    "粮仓", "木场", "营地", "祭坛", "神庙", "村落", "粮田", "农田",
    "药圃", "校场", "祠堂", "水车", "石桥", "箭塔", "篝火", "大坝",
    "灯塔", "渔船", "码头", "仓库", "市场", "木屋", "圣所", "船坞",
    "采粮", "伐木", "营建", "供奉", "建造", "修筑", "神迹", "甘霖",
    "巧工", "召民", "雷霆", "祭典", "祈雨", "献礼", "村民", "工人",
    "潮汐圣杯", "熔炉战锤", "山岩符石", "风暴战旗", "白桦之枝",
    "潮生瓶", "赤炼锤", "镇山印", "鸣风幡", "回春枝",
    "潮涌", "锻造", "岩盾", "北风", "复苏", "天工", "山佑", "御风", "森罗",
    "赐福", "施展", "这里", "石泉", "野莓坡", "倒木滩", "苇丛", "取水", "采果梳", "族人", "共用水器", "立约", "组装",
)
_INITIAL_PROMPT = "文明模拟游戏词汇：" + "、".join(_PROMPT_WORDS)

# 常见繁体（含游戏建筑/指令用字）到简体的逐字兼容表
_TRAD_TO_SIMP = (
    "賜赐 組组 裝装 選选 灘滩 葦苇 叢丛 議议 糧粮 倉仓 場场 採采 營营 設设 築筑 壇坛 廟庙 燈灯 漁渔 碼码 頭头 藥药 橋桥 車车 壩坝"
    " 跡迹 蹟迹 聖圣 圖图 騰腾 礦矿 獵猎 魚鱼 塢坞 農农 鐵铁 庫库 衛卫 牆墙 門门 爐炉"
    " 窯窑 網网 閣阁 樓楼 臺台 階阶 溝沟 園园 種种 醫医 館馆 鋪铺 鎮镇 閘闸 宮宫 觀观"
    " 剎刹 灣湾 島岛 嶼屿 嵐岚 風风 雲云 電电 龍龙 鳳凤 獸兽 戰战 鬥斗 軍军 隊队 鄉乡"
    " 縣县 區区 國国 華华 東东 馬马 豬猪 雞鸡 鴨鸭 鵝鹅 穀谷 麥麦 銅铜 銀银 錢钱 資资"
    " 產产 業业 動动 員员 勞劳 務务 師师 學学 術术 藝艺 樂乐 慶庆 豐丰 穫获 槳桨 錨锚"
    " 纜缆 繩绳 磚砖 鋤锄 鏟铲 鋸锯 錘锤 釘钉 鎖锁 鑰钥 齒齿 髮发 臉脸 腳脚 脈脉 鱗鳞"
    " 鰭鳍 鰓鳃 靈灵 眾众 莊庄 嶺岭 窩窝 樹树 葉叶 實实 殼壳 漿浆 氣气 時时 歲岁 節节"
    " 溫温 涼凉 乾干 濕湿 澇涝 災灾 難难 禍祸 祿禄 壽寿 賀贺 獻献 禮礼 儀仪 會会 約约"
    " 爭争 機机 運运 數数 計计 帳账 冊册 標标 號号 稱称 謂谓 語语 詞词 讀读 寫写 書书"
    " 畫画 調调 聲声 響响 講讲 喚唤 誦诵 禱祷 願愿 請请 謝谢 無无 沒没 從从 來来 過过"
    " 經经 歷历 開开 關关 啟启 閉闭 進进 後后 裡里 內内 間间 邊边 選选 擇择 暫暂 續续"
    " 繼继 專专 談谈 貢贡 還还 納纳 視视 項项 結结 對对 錯错 廠厂 鋼钢 飼饲 養养 織织"
    " 紡纺 煉炼 鑄铸 鍛锻 鏽锈 鑿凿 籃篮 簍篓 籮箩 罈坛 甕瓮 壺壶 盤盘 鍋锅 煙烟 燭烛"
    " 籠笼 傘伞 鐘钟 鑼锣 璽玺 劍剑 槍枪 彈弹 貼贴 針针 尋寻 與与 這这 說说 麼么 嗎吗"
    " 個个 們们 為为 於于 並并 讓让 給给 帶带 領领 點点 擊击 殺杀 敵敌 遙遥 遠远 離离"
    " 幾几 兩两 萬万 億亿 層层 雙双 單单 隻只 麵面 遊游 戲戏 劇剧 體体 驗验 證证"
    " 據据 應应 該该 將将 傳传 統统 親亲 愛爱 護护 禦御 敗败 勝胜 負负 傷伤 復复"
    " 興兴 廢废 壞坏 舊旧 補补 劃划 紙纸 筆笔 硯砚 聽听 見见 覺觉 話话 問问 幟帜"
    " 壘垒 蓋盖 戶户 頂顶 簷檐 棟栋 霧雾 鳥鸟 蟲虫 龜龟 鶴鹤 貓猫 獅狮 鷹鹰 鴉鸦 鵲鹊"
)
_TRAD_MAP = {}
for _pair in _TRAD_TO_SIMP.split():
    _TRAD_MAP[ord(_pair[0])] = _pair[1]
del _pair

# 极具体的游戏词语音误识别替换（按顺序应用）。只收完整词组，
# 不改动“流利”“水神”等单独出现的正常词语，避免过度纠正。
_ART_ALIAS_FIXES = (
    ("潮生瓶", "潮汐圣杯"),
    ("赤炼锤", "熔炉战锤"),
    ("镇山印", "山岩符石"),
    ("鸣风幡", "风暴战旗"),
    ("回春枝", "白桦之枝"),
)
_POWER_ALIAS_FIXES = (
    ("天工", "锻造"),
    ("山佑", "岩盾"),
    ("御风", "北风"),
    ("森罗", "复苏"),
)
_POWER_VERBS = ("施放", "施展", "释放", "发动", "强化", "催动")
_PHRASE_FIXES = (
    ("流利瓦", "琉璃瓦"),
    ("流里瓦", "琉璃瓦"),
    ("流璃瓦", "琉璃瓦"),
    ("琉利瓦", "琉璃瓦"),
    ("水神店", "水神殿"),
) + _ART_ALIAS_FIXES + tuple(
    (verb + old, verb + new)
    for old, new in _POWER_ALIAS_FIXES
    for verb in _POWER_VERBS
)

_ZERO_WIDTH_RE = re.compile(r"[\s\u200b-\u200f\ufeff]+")
_MEANINGFUL_RE = re.compile(r"[^\W_]+", re.UNICODE)

# 静音判定阈值（16 位满幅 32768）
_SILENCE_PEAK = 250
_SILENCE_RMS = 60.0

_model = None
_model_lock = threading.Lock()
_infer_lock = threading.Lock()


def _cache_roots():
    roots = []
    for key in ("HUGGINGFACE_HUB_CACHE", "HF_HUB_CACHE"):
        val = os.environ.get(key, "").strip()
        if val:
            roots.append(os.path.expanduser(val))
    hf_home = os.environ.get("HF_HOME", "").strip()
    if hf_home:
        hf_home = os.path.expanduser(hf_home)
        roots.append(os.path.join(hf_home, "hub"))
        roots.append(hf_home)
    xdg = os.environ.get("XDG_CACHE_HOME", "").strip()
    if xdg:
        roots.append(os.path.join(os.path.expanduser(xdg), "huggingface", "hub"))
    roots.append(os.path.join(os.path.expanduser("~"), ".cache", "huggingface", "hub"))

    unique = []
    seen = set()
    for root in roots:
        key = os.path.normcase(os.path.abspath(root))
        if key not in seen:
            seen.add(key)
            unique.append(root)
    return unique


def _find_cached_base_model():
    """优先找到本机已缓存的基础模型快照目录。"""
    repo_dir = "models--" + _DEFAULT_MODEL_ID.replace("/", "--")
    for root in _cache_roots():
        snapshots = os.path.join(root, repo_dir, "snapshots")
        if not os.path.isdir(snapshots):
            continue
        try:
            names = sorted(os.listdir(snapshots), reverse=True)
        except OSError:
            continue
        for name in names:
            candidate = os.path.join(snapshots, name)
            if os.path.isfile(os.path.join(candidate, "model.bin")):
                return os.path.abspath(candidate)
    return None


def _resolve_model_source():
    """解析模型来源：环境变量覆盖 > 本机缓存路径 > 模型名（仍禁止下载）。"""
    override = os.environ.get(_MODEL_ENV, "").strip()
    if override:
        expanded = os.path.expanduser(override)
        looks_like_path = (
            os.path.isabs(expanded)
            or expanded.startswith(("./", "../", ".\\", "..\\"))
            or "\\" in expanded
            or bool(re.match(r"^[A-Za-z]:", expanded))
        )
        if os.path.isdir(expanded):
            return os.path.abspath(expanded)
        if looks_like_path:
            raise ValueError("语音模型路径不存在，请检查 TIDE_WHISPER_MODEL 设置")
        # 允许模型名/仓库名覆盖，但仍由 local_files_only=True 禁止联网下载
        return override

    cached = _find_cached_base_model()
    if cached:
        return cached
    return _DEFAULT_MODEL_ID


def _get_model():
    global _model
    if _model is not None:
        return _model
    with _model_lock:
        if _model is not None:
            return _model
        try:
            from faster_whisper import WhisperModel
        except Exception:
            raise ValueError("本机未安装语音识别组件，暂时无法使用语音输入")
        source = _resolve_model_source()
        try:
            model = WhisperModel(
                source,
                device="cpu",
                compute_type="int8",
                local_files_only=True,
            )
        except ValueError:
            raise
        except Exception:
            raise ValueError("语音识别模型加载失败，请检查本机模型文件是否完整")
        _model = model
        return _model


def _validate_wav(wav_bytes):
    """校验 WAV 并返回原始字节；不合规时抛出友好 ValueError。"""
    if isinstance(wav_bytes, (bytearray, memoryview)):
        data = bytes(wav_bytes)
    elif isinstance(wav_bytes, bytes):
        data = wav_bytes
    else:
        raise ValueError("音频数据格式不正确，请重新录音")

    if not data:
        raise ValueError("音频数据为空，请重新录音")
    if len(data) > _MAX_BYTES:
        raise ValueError("录音太长，请控制在18秒以内")
    if len(data) < 12:
        raise ValueError("音频文件不完整，请重新录音")
    if data[:4] != b"RIFF" or data[8:12] != b"WAVE":
        raise ValueError("无法识别音频格式，请重新录音")
    riff_size = struct.unpack("<I", data[4:8])[0]
    if riff_size not in (0, 0xFFFFFFFF) and riff_size + 8 > len(data) + 1:
        raise ValueError("音频文件不完整，可能被截断，请重新录音")

    try:
        with wave.open(io.BytesIO(data), "rb") as wf:
            channels = wf.getnchannels()
            sampwidth = wf.getsampwidth()
            rate = wf.getframerate()
            comptype = wf.getcomptype()
            nframes = wf.getnframes()
            raw = wf.readframes(nframes)
    except EOFError:
        raise ValueError("音频文件不完整，可能被截断，请重新录音")
    except (wave.Error, struct.error):
        raise ValueError("无法识别音频格式，请使用单声道16kHz 16位PCM录音")

    if channels != _CHANNELS:
        raise ValueError("仅支持单声道录音，请检查麦克风设置")
    if sampwidth != _SAMPLE_WIDTH:
        raise ValueError("仅支持16位PCM录音")
    if rate != _SAMPLE_RATE:
        raise ValueError("录音采样率需为16kHz")
    if comptype != "NONE":
        raise ValueError("仅支持未压缩PCM录音")

    if nframes <= 0:
        raise ValueError("录音太短，请说完整指令")
    expected = nframes * sampwidth * channels
    if len(raw) < expected or len(raw) % sampwidth != 0:
        raise ValueError("音频文件不完整，可能被截断，请重新录音")
    raw = raw[:expected]

    duration = nframes / float(rate)
    if duration < _MIN_SECONDS:
        raise ValueError("录音太短，请说完整指令")
    if duration > _MAX_SECONDS:
        raise ValueError("录音太长，请控制在18秒以内")

    samples = array.array("h")
    samples.frombytes(raw)
    if sys.byteorder != "little":
        samples.byteswap()

    peak = 0
    total = 0
    for value in samples:
        if value < 0:
            value = -value
        if value > peak:
            peak = value
        total += value * value
    rms = math.sqrt(total / float(len(samples))) if samples else 0.0
    if peak < _SILENCE_PEAK or rms < _SILENCE_RMS:
        raise ValueError("没有检测到声音，请靠近麦克风重新说话")

    return data


def _normalize_text(text):
    """去掉空格/零宽字符，繁体转简体，并修正极具体的游戏词误识别。"""
    if not text:
        return ""
    cleaned = _ZERO_WIDTH_RE.sub("", str(text))
    cleaned = cleaned.translate(_TRAD_MAP)
    for wrong, right in _PHRASE_FIXES:
        cleaned = cleaned.replace(wrong, right)
    # Full short utterances only. The client still asks before spending power.
    matched = re.fullmatch(r"(请|帮我)?(?:[伺次赐似刺慈][服伏浮福幅扶付复]|祭福)(这里|石泉|施泉|他|她|这位族人|野莓坡|倒木滩|苇丛)[。！!]?", cleaned)
    if matched:
        return "赐福" + matched.group(2).replace("施泉", "石泉")
    return cleaned


def transcribe(wav_bytes):
    """将 WAV 音频转写为中文文本。

    参数为 WAV 原始字节（单声道 16kHz 16 位 PCM，时长 0.25~18 秒）。
    成功返回去空格、简繁体兼容后的识别文本；失败抛出 ValueError。
    """
    data = _validate_wav(wav_bytes)
    model = _get_model()

    parts = []
    with _infer_lock:
        try:
            result = model.transcribe(
                io.BytesIO(data),
                language="zh",
                task="transcribe",
                beam_size=5,
                temperature=0.0,
                condition_on_previous_text=False,
                initial_prompt=_INITIAL_PROMPT,
                vad_filter=False,
                without_timestamps=True,
            )
        except Exception:
            raise ValueError("语音识别失败，请稍后重试")
        if not isinstance(result, tuple) or len(result) < 2:
            raise ValueError("语音识别失败，请稍后重试")
        segments = result[0]
        try:
            for segment in segments:
                seg_text = getattr(segment, "text", "") or ""
                if not str(seg_text).strip():
                    continue
                no_speech = getattr(segment, "no_speech_prob", 0.0)
                if isinstance(no_speech, (int, float)) and no_speech >= 0.9:
                    continue
                parts.append(str(seg_text))
        except Exception:
            raise ValueError("语音识别失败，请稍后重试")

    text = _normalize_text("".join(parts))
    if not text or not _MEANINGFUL_RE.search(text):
        raise ValueError("没有识别到语音内容，请靠近麦克风重新说话")
    return text
