"""ストーリー1〜5編のステージを作る。params.json（調整済みの目標・手数・★）があれば使う。
python gen_stages.py <出力 story-stages.ts> [params.json]"""
import json, random, sys

# どのステージも、エンドレスと同じくらい小さい盤面（12〜21マス）から始めて、
# コンボで雲を広げながら目標をめざす
SHAPES = {
 'plus':  ['.oo.', 'oooo', 'oooo', '.oo.'],                      # 12
 'dia':   ['..o..', '.ooo.', 'ooooo', '.ooo.', '..o..'],          # 13
 'heart': ['.o.o.', 'ooooo', 'ooooo', '.ooo.', '..o..'],          # 15
 'sq4':   ['oooo', 'oooo', 'oooo', 'oooo'],                       # 16
 'L':     ['ooo..', 'ooo..', 'ooooo', 'ooooo'],                   # 16
 'T':     ['ooooo', 'ooooo', '.ooo.', '.ooo.'],                   # 16
 'step':  ['ooo..', 'oooo.', 'ooooo', '.oooo'],                   # 16
 'cross': ['.ooo.', 'ooooo', 'ooooo', '.ooo.', '..o..'],          # 17
 'egg':   ['..oo.', '.oooo', 'ooooo', '.oooo', '..oo.'],          # 17
 'H':     ['oo.oo', 'ooooo', 'ooooo', 'oo.oo'],                   # 18
 'flow':  ['.oo..', 'oooo.', 'ooooo', 'ooooo', '..oo.'],          # 18
 'cloud': ['.ooo.', 'ooooo', 'ooooo', 'ooooo', '..o..'],          # 19
 'twin':  ['ooo.ooo', 'ooooooo', 'ooo.ooo'],                      # 19
 'r45':   ['ooooo', 'ooooo', 'ooooo', 'ooooo'],                   # 20
 'oct':   ['.ooo.', 'ooooo', 'ooooo', 'ooooo', '.ooo.'],          # 21
}
CODE = {'pink':'p','blue':'b','green':'g','red':'r','purpule':'v'}

# 編ごとの設定：見つけるキャラの色・使う盤面・目標の並び
CH = {
 'c1': dict(friend='blue',    shapes=['sq4','plus','cross','dia','egg','L','heart','cloud','T','oct'],   prev='green'),
 'c2': dict(friend='red',     shapes=['cross','egg','sq4','dia','cloud','H','flow','plus','T','oct'],     prev='blue'),
 'c3': dict(friend='pink',    shapes=['oct','cloud','L','dia','twin','egg','sq4','step','H','heart'],  prev='red'),
 'c4': dict(friend='purpule', shapes=['oct','dia','T','plus','twin','egg','cross','r45','step','cloud'], prev='pink'),
 'c5': dict(friend=None,      shapes=['r45','H','heart','egg','twin','dia','oct','step','flow','cloud'],  prev='purpule'),
}
LEVEL = {'c1':0,'c2':1,'c3':2,'c4':3,'c5':4}

def goal_for(ch, n, cfg):
    L = LEVEL[ch]; F = cfg['friend']
    # 「雲を広げる」を多めにする（このゲームのいちばんの楽しさ）
    pattern = ['score','area','color_prev','lines','area','color_f','score','area','lines','color_f']
    if ch == 'c5':
        pattern = ['area','color:red','lines','color:pink','area','color:blue','score','color:purpule','area','color:green']
    kind = pattern[n-1]
    if kind == 'score':  return {'type':'score','target': 500 + L*200 + n*100}
    if kind == 'lines':  return {'type':'lines','target': 4 + L + n//3}
    if kind == 'area':   return {'type':'area','target': 0}  # 盤面の広さから決める
    if kind == 'color_prev': return {'type':'color','color':cfg['prev'],'target': 7 + L}
    if kind == 'color_f':    return {'type':'color','color':F,'target': 8 + L*2 + (n==10)*4}
    if kind.startswith('color:'): return {'type':'color','color':kind[6:],'target': 9 + n//2}

def moves_for(ch, n):
    return 14 + LEVEL[ch] + n//2

def build(params):
    out = {}
    for ch, cfg in CH.items():
        rnd = random.Random(f'cosmii-{ch}')
        stages = []
        for n in range(1, 11):
            sid = f'{ch}-{n}'
            shape = [list(r) for r in SHAPES[cfg['shapes'][n-1]]]
            cells = [(r,c) for r,row in enumerate(shape) for c,ch_ in enumerate(row) if ch_=='o']
            goal = goal_for(ch, n, cfg)
            # はじめから置く Cosmii（目標の色を多めに）。列がそろわないよう各行・各列1こまで
            k = 1 + (LEVEL[ch] >= 2) + (n >= 6)
            used_r, used_c = set(), set()
            pref = goal.get('color') or cfg['friend'] or 'pink'
            rnd.shuffle(cells)
            for (r,c) in cells:
                if k == 0: break
                if r in used_r or c in used_c: continue
                color = pref if rnd.random() < .6 else rnd.choice(list(CODE))
                shape[r][c] = CODE[color]; used_r.add(r); used_c.add(c); k -= 1
            area = sum(1 for row in shape for x in row if x != '.')
            if goal['type'] == 'area':
                goal['target'] = area + 12 + LEVEL[ch]*3 + n
            moves = moves_for(ch, n)
            stars = None
            p = params.get(sid)
            if p:
                goal['target'] = p['target']; moves = p['moves']; stars = p.get('stars')
            if not stars:
                stars = [goal['target']*2 if goal['type']=='score' else 1200+LEVEL[ch]*400+n*80, 0]
                stars[1] = int(stars[0]*1.4)
            if goal['type'] == 'score':
                r50 = lambda v: int(round(v / 50) * 50)
                stars = [max(stars[0], r50(goal['target'] * 1.2)), 0]
                stars[1] = max(p['stars'][1] if p else 0, r50(stars[0] * 1.35))
            st = dict(id=sid, no=n, moves=moves, goal=goal, stars=stars, shape=[''.join(r) for r in shape])
            stages.append(st)
        out[ch] = stages
    return out

def ts(out):
    lines = ['/* ストーリー1〜5編のステージ（tools/story/gen_stages.py で作ったもの。手で直してもよい） */',
             "import type { StageDef } from './story.js';", '']
    for ch, stages in out.items():
        lines.append(f'export const STAGES_{ch.upper()}: StageDef[] = [')
        for s in stages:
            g = s['goal']
            if g['type']=='color': gs = f"{{ type: 'color', color: '{g['color']}', target: {g['target']} }}"
            else: gs = f"{{ type: '{g['type']}', target: {g['target']} }}"
            shape = ', '.join(f"'{r}'" for r in s['shape'])
            lines.append(f"  {{ id: '{s['id']}', no: {s['no']}, moves: {s['moves']}, goal: {gs}, stars: [{s['stars'][0]}, {s['stars'][1]}],")
            lines.append(f"    shape: [{shape}] }},")
        lines.append('];'); lines.append('')
    return '\n'.join(lines)

if __name__ == '__main__':
    params = json.load(open(sys.argv[2])) if len(sys.argv) > 2 else {}
    open(sys.argv[1],'w').write(ts(build(params)))
    print('ok')
