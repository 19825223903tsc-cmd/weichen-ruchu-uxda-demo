import * as THREE from 'three';

export const zunRimSwitch = .68;

export const inspections = {
  1: {
    label:'斜光位置', hint:'横拖粒子画面，移动斜光',
    source:'https://www.hbww.org.cn/xwdt/p/6865.html',
    stops:[['左侧光',0.24],['右侧光',0.76]],
    finding:()=> '留意双眼：两眼的浅雕呈倒八字形，斜光能帮助看清它们的方向。',
    photos:[['原始近照','reference-1.jpg',
      '看图右侧的原始参考近照。倒八字形眼、宽鼻和扁方的口是这件玉人像的正面特征。']],
  },
  2: {
    label:'转动瓶身', hint:'横拖粒子画面，转瓶找画',
    source:'https://www.hbww.org.cn/xwdt/p/9513.html',
    stops:[['看下一面',null]],
    finding:()=> '瓶身的开光各围住一幅画。可在原照中查看兰、莲、菊、梅鹤四个题材。',
    photos:[
      ['王羲之爱兰','reference-2.jpg','从画幅中看看人物与兰的关系。'],
      ['周敦颐爱莲','reference-3.jpg','在画幅中找荷叶和莲花。'],
      ['陶渊明爱菊','reference-4.jpg','留意人物附近的菊花。'],
      ['林和靖爱梅鹤','reference-5.jpg','林和靖即林逋。看图中梅与鹤的位置。'],
    ],
  },
  3: {
    label:'从下往上', hint:'从虎座向上拖动',
    source:'https://www.hbww.org.cn/xwdt/p/6883.html',
    stops:[['虎座',0.20],['凤架',0.46],['悬鼓',0.72]],
    finding:focus=>focus<0.33
      ? '虎座在最下层。找两只卧虎，再沿着它们的背向上看。'
      : focus<0.58 ? '凤鸟立在虎背上。两只凤鸟之间留出了挂鼓的空间。'
      : '中间的鼓悬在两只凤鸟之间。回看原照，找出悬鼓与凤架的关系。',
    photos:[['九连墩藏品','reference-6.jpg',
      '湖北省博物馆藏九连墩虎座鸟架鼓。请在原照上从下向上找虎、凤鸟、悬鼓。']],
  },
  4: {
    source:'https://www.hbww.org.cn/zgzb/p/6911.html',
    stops:[['看盘沿',.48],['看尊口',.93]],
    finding:focus=>focus<zunRimSwitch
      ? '外圈是盘沿。沿这道亮起的边缘找盘上的镂空纹饰。'
      : '上方是尊口。对照近照，看看沿口盘绕的多层龙蛇纹。',
    photos:[
      ['整体','reference-7.jpg','从上方看，尊位于盘中央。比一比高处的尊口和外圈的盘沿。'],
      ['盘沿','reference-8.jpg','沿外侧盘沿观察镂空纹饰和把手。'],
      ['尊口','reference-9.jpg','从斜上方看尊口，多层龙蛇镂空附饰围住中央的开口。'],
    ],
  },
};


export function makeDrumRings(bounds, span) {
  const geometry = new THREE.RingGeometry(0.971, 1, 112);
  const group = new THREE.Group();
  const rings = [0, 0.16].map((delay, index)=>{
    const material = new THREE.MeshBasicMaterial({
      color:index===0 ? '#b7c19b' : '#a4ae89', opacity:0, transparent:true,
      side:THREE.DoubleSide, toneMapped:false, depthWrite:false,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.rotation.y = Math.PI/2;
    mesh.visible = false;
    mesh.renderOrder = 2;
    mesh.position.set(bounds.max.x, bounds.min.y+span.y*0.48, bounds.min.z+span.z*0.5);
    group.add(mesh);
    return {mesh, delay, strength:index===0 ? 0.75 : 0.50};
  });
  return {
    group,
    update(time, visible) {
      group.visible=visible;
      if (!visible) return;
      const sinceStrike = time;
      for (const {mesh,delay,strength} of rings) {
        const age = (sinceStrike-delay) / 1.28;
        mesh.visible = age > 0 && age < 1;
        if (!mesh.visible) continue;
        const radius = 0.07 + age*1.87;
        mesh.position.x = bounds.max.x + span.x*(0.025+age*0.095);
        mesh.scale.set(span.z*0.47*radius, span.y*0.265*radius, 1);
        mesh.material.opacity = strength * THREE.MathUtils.smoothstep(age,0,0.14) * (1-age)**.95;
      }
    },
    visibleCount:()=>group.visible ? rings.filter(({mesh})=>mesh.visible).length : 0,
    dispose() {
      geometry.dispose();
      rings.forEach(({mesh})=>mesh.material.dispose());
    },
  };
}

export function soundDrum({context,master}) {
  if (context.state!=='running') return;
  const start = context.currentTime + 0.005;
  for (const [frequency, peak, decay] of [[101,0.14,0.38],[167,0.049,0.23],[286,0.022,0.12]]) {
    const voice = context.createOscillator();
    const gain = context.createGain();
    voice.type='sine';
    voice.frequency.setValueAtTime(frequency*1.12,start);
    voice.frequency.exponentialRampToValueAtTime(frequency,start+0.085);
    gain.gain.setValueAtTime(0.0001,start);
    gain.gain.exponentialRampToValueAtTime(peak,start+0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001,start+decay);
    voice.connect(gain).connect(master);
    voice.start(start);
    voice.stop(start+decay+0.03);
  }
}
