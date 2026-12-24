"""Local push-to-talk. No recording is written to disk or sent online."""
import io, sys, threading, wave
from pathlib import Path
import voice_asr
def capture():
    import sounddevice as sd
    stop=threading.Event()
    threading.Thread(target=lambda: (sys.stdin.readline(),stop.set()),daemon=True).start()
    buf=io.BytesIO()
    with wave.open(buf,'wb') as out:
        out.setparams((1,2,16000,0,'NONE',''))
        with sd.RawInputStream(samplerate=16000,channels=1,dtype='int16',blocksize=800) as mic:
            for _ in range(240):
                if stop.is_set():break
                data,_=mic.read(800)
                out.writeframes(bytes(data))
    return buf.getvalue()

if __name__=='__main__':
    try:
        wav=Path(sys.argv[1]).read_bytes() if len(sys.argv)>1 else capture()
        print(voice_asr.transcribe(wav),flush=True)
    except ValueError as exc:
        print(str(exc)[:80], file=sys.stderr);sys.exit(2)
    except Exception:
        print('无法使用系统默认麦克风或本地语音模型',file=sys.stderr);sys.exit(3)
