"""The off-roader of the web game (games/first-night/tools/build_car.py) with a real cabin inside it.
usage: python build_jeep.py <out dir> [preview prefix]"""
import re, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import interior
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../games/first-night/tools/build_car.py')).read()
def sub(a, b, n=1):
    global src; assert src.count(a) >= 1, a; src = src.replace(a, b) if n == 0 else src.replace(a, b, n)
sub("'plate', 'dark']", "'plate', 'dark'] + interior.EXTRA"); sub("'steer': []}", "'steer': [], **{k: [] for k in interior.PARTS}}")
a, b = src.index('# --- interior'), src.index('# --- nose'); assert b > a
src = src[:a] + "def set_cur(k):\n    global cur; cur = k\ndef get_cur(): return cur\ninterior.use(globals()); CAB = interior.cabin('jeep')\n" + src[b:]
src = re.sub(r"\nfor x in \(-\.42, \.30\): tube\(\[\(x, YB[^\n]*", "", src, count=1) # the old wipers do not move
sub("bp = raw['body'][0]", "interior.carve(raw, 'jeep'); bp = np.concatenate([raw['body'][0], raw['cabin'][0]])"); sub("if name == 'body':", "if name in ('body', 'cabin'):"); sub("'steer': [.38, 1.19, .33]}", "**CAB}")
sub("for ob in groups['steer']: ob.matrix_world = Matrix.Translation((.38, -.33, 1.19)) @ Matrix.Rotation(1.1, 4, 'X')", "interior.preview(groups, CAB)")
sub("dark=(.012, .012, .014))", "dark=(.012, .012, .014), **interior.COLOURS)")
exec(compile(src, 'build_car.py', 'exec'), globals())
