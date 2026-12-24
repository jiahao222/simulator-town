"""Exercise the same QuickJS DLL and world bundle used by the desktop player."""
from pathlib import Path
import json
exec((Path(__file__).with_name('check.py')).read_text(encoding='utf-8').split('\ncreate()\n',1)[0])
create()
try:
    f=step(seed=71,radius=128,devotion=True,model='deepseek-test',auto=False)
    assert not f['hands']['climate']['fire'] and not f['hands']['climate']['shelter']
    assert f['power']==0 and f['hands']['divinity']['source']=='献祭'
    menu=step('focus','sky')['menu']
    assert [p['label'] for p in menu]==['赐福','神谕','灾难'],menu
    assert any(p['key']=='rain' for p in step('use','favor')['menu'])
    step('cancel')
    assert '神力' in step('utterance','神谕你们要过河')['message']
    text='世界将降下大雨'
    request=step('utterance',text)['outbound']
    packet=json.loads(request['body'])
    assert packet['max_tokens']==96 and text in packet['messages'][1]['content']
    def reply(req,ops):
        payload={'choices':[{'message':{'content':json.dumps({'a':ops})}}]}
        step(replyId=req['id'],reply=json.dumps(payload))
        return step()
    ops=[['wet','world',2],['refill'],['grow'],['quench'],['witness']]
    f=reply(request,ops)
    assert not f['pending'] and '神力不足' in f['message'], f['message']
    for i in range(11000):
        f=step(dt=.15873016)
        assert f['power']==0
        if f['hands']['offer']:break
    assert f['hands']['offer']
    amount=f['hands']['offering']['gain']
    menu=step('focus','hearth')['menu']
    assert any(x['key']=='accept' for x in menu),menu
    assert step('use','accept')['pending']
    assert step('ok')['power']==amount
    f=reply(step('utterance',text)['outbound'],ops)
    assert f['pending'] and f['power']==amount and f['cost']==8
    assert step('cancel')['power']==amount
    f=reply(step('utterance',text)['outbound'],ops)
    f=step('ok')
    assert f['power']==amount-8 and f['hands']['climate']['rain']>11.9
    assert f['hands']['climate']['fire']==0 and f['hands']['divinity']['spent']==8
    print('Packaged DLL, day', f['day'],'offering',amount,'model envelope, cancel, commit, rain',f['power'])
finally:
    lib.fk_close(world)

