# Sign sheet: neon words, container markings, warning plates. python build_signs.py <out.webp> <sheet.json>
import sys,json,io,random
from PIL import Image,ImageDraw,ImageFont,ImageFilter
from fontTools.ttLib import TTFont
D='../../../node_modules/@fontsource/oswald/files/oswald-%s-%d-normal.woff2'
def ttf(s,w):
    f=TTFont(D%(s,w));f.flavor=None;b=io.BytesIO();f.save(b);return b.getvalue(),set(f.getBestCmap())
F={(s,w):ttf(s,w) for s in('cyrillic','latin') for w in(400,700)}
def text(d,x,y,t,h,fill,w=700,track=0):
    for ch in t:
        k=next((s for s in('cyrillic','latin') if ord(ch) in F[s,w][1]),'latin');f=ImageFont.truetype(io.BytesIO(F[k,w][0]),h)
        d.text((x,y),ch,font=f,fill=fill,anchor='ls');x+=f.getlength(ch)+track
    return x
S=1024;im=Image.new('RGBA',(S,S),(0,0,0,0));sheet={};random.seed(4)
def put(name,x,y,w,h,draw,glow=None):
    t=Image.new('RGBA',(w,h),(0,0,0,0));draw(ImageDraw.Draw(t),w,h)
    if glow:
        g=t.filter(ImageFilter.GaussianBlur(9));b=Image.new('RGBA',(w,h),(6,7,10,255));g.putalpha(g.getchannel('A').point(lambda v:int(v*.75)));b.alpha_composite(g);b.alpha_composite(t);t=b
    im.paste(t,(x,y));sheet[name]=[(x+1)/S,1-(y+h-1)/S,(x+w-1)/S,1-(y+1)/S]
def neon(t,col,track=8):
    def f(d,w,h):
        size=int(h*.74);tw=text(ImageDraw.Draw(Image.new('L',(4,4))),0,0,t,size,0,track=track)-track;x=(w-tw)/2
        text(d,x,h*.84,t,size,col,track=track)
        hot=tuple(int(c+(255-c)*.55) for c in col);k=int(size*.985);text(d,x+1,h*.835,t,k,hot,w=400,track=track+(tw/len(t))*.12)
    return f
def neon1(t,col,track=8):
    def f(d,w,h):
        size=int(h*.74);tw=text(ImageDraw.Draw(Image.new('L',(4,4))),0,0,t,size,0,track=track)-track;text(d,(w-tw)/2,h*.84,t,size,col,track=track)
    return f
put('port',0,0,512,160,neon1('ПОРТ 7',(255,64,92)),1)
put('zlyva',512,0,512,160,neon1('ЗЛИВА',(60,220,255),16),1)
put('dock',0,160,400,120,neon1('ДОК Б',(255,170,40)),1)
put('night',400,160,400,120,neon1('24 / 7',(150,110,255)),1)
def arrow(d,w,h):
    for i in range(3):
        x=20+i*62;d.line([(x,18),(x+44,h/2),(x,h-18)],fill=(70,255,170),width=15,joint='curve')
put('arrow',800,160,224,120,arrow,1)
def hz(d,w,h):
    d.rectangle([0,0,w,h],fill=(20,20,20,255))
    for x in range(-h,w+h,56):d.polygon([(x,h),(x+28,h),(x+28+h,0),(x+h,0)],fill=(232,170,20,255))
    r=random.Random(1)
    for _ in range(260):x,y=r.random()*w,r.random()*h;d.line([(x,y),(x+r.random()*22,y+r.random()*3)],fill=(40,36,30,170),width=1)
put('hazard',0,280,512,48,hz)
def mark(big,small,col=(235,235,230,235)):
    def f(d,w,h):
        text(d,8,h*.62,big,int(h*.6),col,track=5);text(d,10,h*.93,small,int(h*.24),col,400,2)
        r=random.Random(big)
        for _ in range(110):x,y=r.random()*w,r.random()*h;d.ellipse([x,y,x+r.random()*9,y+r.random()*5],fill=(0,0,0,0))
    return f
for i,(a,b) in enumerate([('ДНІПРО','DNPR 204 817 3   22G1'),('ЧАЙКА','CHKA 771 002 9   22G1'),('МОРЕ+','MORE 450 118 6   45R1'),('ВІТЕР','VITR 093 554 1   22G1')]):put('mark%d'%i,(i%2)*512,328+(i//2)*150,512,150,mark(a,b))
def sign(bg,fg,l1,l2):
    def f(d,w,h):
        d.rounded_rectangle([0,0,w-1,h-1],14,fill=bg);d.rounded_rectangle([7,7,w-8,h-8],10,outline=fg,width=4)
        for t,y,s in((l1,h*.52,int(h*.36)),(l2,h*.84,int(h*.22))):
            tw=text(ImageDraw.Draw(Image.new('L',(4,4))),0,0,t,s,0,track=2);text(d,(w-tw)/2,y,t,s,fg,track=2)
    return f
put('smoke',0,628,256,140,sign((180,30,30,255),(250,240,230,255),'НЕ КУРИТИ','паливо поруч'))
put('gate',256,628,256,140,sign((24,60,120,255),(240,245,250,255),'ВОРОТА 3','навантаження'))
def big(n):
    def f(d,w,h):
        tw=text(ImageDraw.Draw(Image.new('L',(4,4))),0,0,n,int(h*.9),0);text(d,(w-tw)/2,h*.93,n,int(h*.9),(238,238,230,215))
        r=random.Random(n)
        for _ in range(160):x,y=r.random()*w,r.random()*h;d.ellipse([x,y,x+r.random()*11,y+r.random()*5],fill=(0,0,0,0))
    return f
for i,n in enumerate(('07','12','31','А4')):put('num%d'%i,512+i*128,628,128,140,big(n))
def flame(d,w,h):
    d.polygon([(w/2,3),(w-3,h/2),(w/2,h-3),(3,h/2)],fill=(222,60,24,255));d.polygon([(w*.5,h*.2),(w*.68,h*.55),(w*.6,h*.74),(w*.4,h*.74),(w*.32,h*.55)],fill=(255,240,220,255))
put('flame',0,780,120,120,flame)
def cross(d,w,h):
    d.rectangle([0,0,w,h],fill=(238,240,238,255));a=w*.17;d.rectangle([w/2-a,h*.14,w/2+a,h*.86],fill=(214,30,40,255));d.rectangle([w*.14,h/2-a,w*.86,h/2+a],fill=(214,30,40,255))
put('cross',130,780,120,120,cross)
im.save(sys.argv[1],quality=88,method=6);json.dump(sheet,open(sys.argv[2],'w'))
