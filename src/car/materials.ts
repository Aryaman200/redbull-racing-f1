import {
  Color, DoubleSide, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, type Material,
  type MeshPhysicalMaterialParameters,
} from 'three'

export const COLOURS = { yellow: '#ffc61a', navy: '#0c1a45', white: '#f4f6f9', red: '#e1062c' } as const

const metal = (color: string, roughness: number, extra: MeshPhysicalMaterialParameters = {}): MeshPhysicalMaterial =>
  new MeshPhysicalMaterial({ color, roughness, metalness: 1, ...extra })
const plain = (color: string, roughness: number, extra: MeshPhysicalMaterialParameters = {}): MeshPhysicalMaterial =>
  new MeshPhysicalMaterial({ color, roughness, metalness: 0, ...extra })

/** Woven carbon fibre, worked out from the part's own position, so no shape needs unwrapping. */
function carbonFibre(roughness: number, clearcoat: number): MeshPhysicalMaterial {
  const material = new MeshPhysicalMaterial({ color: '#15181a', roughness, metalness: 0.35, clearcoat, clearcoatRoughness: 0.12, side: DoubleSide })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWeaveAt;\nvarying vec3 vWeaveN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWeaveAt = position;\nvWeaveN = normal;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWeaveAt;\nvarying vec3 vWeaveN;')
      .replace('#include <roughnessmap_fragment>', /* glsl */ `#include <roughnessmap_fragment>
        vec3 weaveN = abs(vWeaveN);
        vec2 weaveUv = weaveN.y > max(weaveN.x, weaveN.z) ? vWeaveAt.xz : weaveN.z > weaveN.x ? vWeaveAt.xy : vWeaveAt.zy;
        weaveUv *= 190.0;
        float fine = 1.0 - smoothstep(0.25, 0.9, max(length(dFdx(weaveUv)), length(dFdy(weaveUv))));
        vec2 tow = floor(weaveUv);
        float over = step(mod(tow.x + tow.y, 4.0), 1.5);
        vec2 inTow = fract(weaveUv) - 0.5;
        float bulge = 1.0 - 1.6 * pow(abs(over > 0.5 ? inTow.y : inTow.x), 2.0);
        float weave = mix(0.5, over * 0.75 + 0.25, fine);
        diffuseColor.rgb *= mix(1.0, (0.55 + weave) * bulge, fine);
        roughnessFactor = clamp(roughnessFactor * (1.25 - 0.5 * weave), 0.05, 1.0);`)
  }
  return material
}

/** Parts of the downloaded model that are only a thin printed film. */
export const isSticker = (name: string): boolean => /decals|number/.test(name)

const finished = new Map<string, Material>()
/** Gives a material from the model file its real surface: the file only knows the colours. */
export function finish({ name, map, color }: MeshStandardMaterial): Material {
  let material = finished.get(name)
  if (material !== undefined) return material
  if (map !== null) map.anisotropy = 16
  const printed = (roughness: number, extra: MeshPhysicalMaterialParameters = {}): MeshPhysicalMaterial =>
    new MeshPhysicalMaterial({ map, roughness, metalness: 0, side: DoubleSide, ...extra })
  const film: MeshPhysicalMaterialParameters = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }
  switch (name) {
    case 'redbull_paint': material = printed(0.42, { metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.045, color: new Color(1.35, 1.35, 1.5) }); break
    case 'redbull_decals': material = printed(0.4, { ...film, clearcoat: 1, clearcoatRoughness: 0.06 }); break
    case 'redbull_number_3': case 'sw_decals': material = printed(0.5, film); break
    case 'redbull_carbon1': material = carbonFibre(0.46, 0.55); break
    case 'redbull_carbon2': material = carbonFibre(0.4, 0.8); break
    case 'redbull_carbon3': material = carbonFibre(0.5, 0.35); break
    case 'redbull_detail': material = printed(0.36, { metalness: 0.55 }); break
    case 'generics2': material = printed(0.6, { metalness: 0.15 }); break
    case 'redbull_wheel_hub': material = printed(0.34, { metalness: 0.5, clearcoat: 0.6, clearcoatRoughness: 0.15 }); break
    case 'sidewall': material = printed(0.84); break
    case 'gp21_cinture': material = printed(0.8); break
    case 'redbull_steeringwheel': material = printed(0.55, { metalness: 0.1 }); break
    case 'glass': material = metal('#10151c', 0.06); break
    case 'redbull_mirror_right': material = metal('#e9eef2', 0.03); break
    case 'rear_light_2': material = printed(0.3, { emissive: '#ff1414', emissiveMap: map, emissiveIntensity: 0.4 }); break
    case 'chrome': material = metal('#c9ced2', 0.2); break
    default: material = plain(`#${color.getHexString()}`, 0.45, { side: DoubleSide })
  }
  material.name = name
  finished.set(name, material)
  return material
}

function make() {
  return {
    carbon: carbonFibre(0.42, 0.9),
    carbonDull: carbonFibre(0.62, 0.1),
    yellow: plain(COLOURS.yellow, 0.35, { clearcoat: 1, clearcoatRoughness: 0.06, side: DoubleSide }),
    white: plain(COLOURS.white, 0.35, { clearcoat: 1, clearcoatRoughness: 0.06, side: DoubleSide }),
    navy: plain(COLOURS.navy, 0.35, { clearcoat: 1, clearcoatRoughness: 0.06, side: DoubleSide }),
    red: metal('#c4122a', 0.32),
    blue: metal('#1f62b8', 0.32),
    aluminium: metal('#d3d7da', 0.28),
    cast: metal('#9aa1a5', 0.52),
    castDark: metal('#5a6267', 0.5),
    steel: metal('#b4b9bd', 0.2),
    darkSteel: metal('#565c61', 0.34),
    gearSteel: metal('#9b9790', 0.25),
    gearGold: metal('#b99a5c', 0.28),
    titanium: metal('#8d8a88', 0.36),
    // Thin and very hot: oxide colours it straw, then violet and blue.
    inconel: metal('#a9835f', 0.3, { iridescence: 0.45, iridescenceIOR: 1.7, iridescenceThicknessMinimum: 150, iridescenceThicknessMaximum: 150 }),
    copper: metal('#c8733f', 0.34),
    brass: metal('#c9a24a', 0.3),
    foil: metal('#dba53a', 0.22),
    rubber: plain('#141516', 0.82),
    tread: plain('#1b1c1d', 0.93),
    black: plain('#111315', 0.45),
    suit: plain('#0f1b44', 0.85, { sheen: 0.6, sheenRoughness: 0.6 }),
    fabric: plain('#20262a', 0.95),
    bladder: plain('#2b2f31', 0.7, { clearcoat: 0.3 }),
    brakeDisc: plain('#34363a', 0.58, { metalness: 0.4 }),
    pad: plain('#4b443d', 0.8),
    orange: plain('#f26a12', 0.42),
    hose: plain('#1a6fd0', 0.4),
    core: metal('#70787d', 0.6),
    visor: metal('#2b3a52', 0.08, { iridescence: 1, iridescenceIOR: 1.8 }),
    hot: new MeshBasicMaterial({ color: new Color('#ffb340').multiplyScalar(1.6), transparent: true, depthWrite: false, opacity: 0 }),
    lamp: new MeshBasicMaterial({ color: '#ff1a1a' }),
  }
}

let kept: ReturnType<typeof make> | undefined
/** Every part shares these, which keeps drawing fast. */
export function materials(): ReturnType<typeof make> {
  kept ??= make()
  return kept
}

const glasses = new Map<Material, Material>()
/** A see-through stand-in for a casing. */
export function glassOf(material: Material): Material {
  let glass = glasses.get(material)
  if (glass === undefined) {
    if (isSticker(material.name)) {
      // The print stays readable, as if floating in the air.
      glass = material.clone()
      glass.opacity = 0.45
      glasses.set(material, glass)
      return glass
    }
    const colour = material instanceof MeshStandardMaterial ? material.color.clone().lerp(new Color('#a9bbe8'), 0.6) : new Color('#a9bbe8')
    glass = new MeshPhysicalMaterial({
      color: colour, transparent: true, opacity: 0.15, roughness: 0.08, metalness: 0.1, depthWrite: false, side: DoubleSide, envMapIntensity: 1.4,
    })
    glasses.set(material, glass)
  }
  return glass
}
