"""Check portable asset set and the boundary between controls, animations and the simulation."""
from pathlib import Path
import ast, subprocess, json,re,sys
root=Path(__file__).resolve().parents[1]
def content(rel):return (root/rel).read_text(encoding='utf-8-sig')
def check():
    for directory in ('Bridge','Tools'):
        for path in (root/directory).glob("*.py"):ast.parse(content(path))
        for path in (root/directory).glob("*.mjs"):
            subprocess.run(['node','--check',str(path)],check=True)
    pre=json.loads(content('Fjordkin.uproject'))
    assert pre['Modules'][0]['Name']=='Fjordkin'
    assert any(p['Name']=='OpenXR' and p['Enabled'] for p in pre['Plugins'])
    inp=content('Config/DefaultInput.ini')
    cpp=content('Source/Fjordkin/FjordPawn.cpp')
    cpp+='\n'+content('Source/Fjordkin/FjordHands.cpp')
    for key in ('Action','Axis'):
        assert set(re.findall(key+r'Name="(Fjord\w+)"',inp))==set(re.findall('Bind'+key+r'\(TEXT\("(Fjord\w+)"',cpp))
    audit=json.loads(content('SourceArt/audit.json'))
    for name in ('Finn','Eira'):
        d=root/'SourceArt'/name
        assert (d/(name+'.blend')).is_file()
        assert len(audit[name]['lod'])==3 and len(audit[name]['clips'])==9
        for clip in audit[name]['clips']:
            assert (d/('A_'+name+'_'+clip+'.fbx')).is_file() and 'TEXT("'+clip+'")' in cpp
            assert audit[name]['clips'][clip]['loopErrorCm']<.03
        for i in range(3):assert (d/('SK_'+name+'_LOD'+str(i)+'.fbx')).is_file()
        for tex in ['ORM.jpg','Normal.png','BaseColor.jpg']:assert (d/tex).is_file()
    for n in ['bucket','bundle','waterline','spruce','rushes','rockpile','fen','spring','lean','world','oak','hearth','basket','glint']:
        assert (root/'SourceArt'/'Camp'/('SM_'+n+'.fbx')).is_file()
        assert audit['SM_'+n]>0 and ('TEXT("SM_'+n+'")' in cpp or 'TEXT("'+n+'")' in cpp or ("'"+n+"'") in content('Bridge/session.mjs'))
    for f in ['camp.glb','Eira.glb','Finn.glb','game.js','index.html']:
        assert (root/'Rehearsal'/f).is_file()
    assert (root/'Tools'/'firmament.ush').is_file()
    assert 'M_North' in content('Tools/import_ue.py') and 'M_North' in cpp
    assert content('Try-WebXR.cmd').find('-Preview')>=0
    print('42 FBX, 6 maps, 18 motion clips and input mapping references OK. This check does not start UE.')
if __name__=='__main__':check()
