// 五中主题的待机舞台：黑板前的讲台地台，以及角色 / 镜头的站位。
// 只依赖 three，不引用教室组件，避免与其他 Agent 的 classroom.js 冲突。
//
// 坐标约定与 classroom-map/classroom.js 的 createClassroomEnvironment 一致：
//   黑板在后墙（-Z 一侧），板面中心 x = -width * 0.04、宽 min(15, width * 0.43)，
//   讲桌与教师椅在板前偏左（x ≈ -1.5）。角色站在讲桌右侧、板前 1.5 个单位处。
import * as THREE from 'three';

const PLAT_H = 0.22; // 地台高度，讲桌和教师椅会略微陷入其中，看起来像是本来就摆在台上
const FLOOR_Y = 0.02; // 教室家具的落地高度（相对 base）

export function createStandbyStage({ width, depth, base }) {
  const backZ = -depth / 2;
  const boardW = Math.min(15, width * 0.43);
  const boardX = -width * 0.04;

  const group = new THREE.Group();
  group.name = 'StandbyStage';

  // ---- 讲台地台：横贯整块黑板前方 ----
  const x0 = boardX - boardW / 2 - 0.6, x1 = boardX + boardW / 2 + 0.6;
  const z0 = backZ + 0.3, z1 = backZ + 3.75;
  const topY = base + FLOOR_Y + PLAT_H;
  const w = x1 - x0, d = z1 - z0, h = topY - (base - 0.02);
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;

  const wood = new THREE.MeshStandardMaterial({ color: 0xa9825a, roughness: 0.62, metalness: 0.02 });
  const edge = new THREE.MeshStandardMaterial({ color: 0x8b6648, roughness: 0.7, metalness: 0.02 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [edge, edge, wood, edge, edge, edge]);
  body.position.set(cx, base - 0.02 + h / 2, cz);
  body.receiveShadow = true;
  body.castShadow = true;
  group.add(body);

  // 台面前沿的压条，让地台在镜头里有一道清楚的边
  const lip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.05, 0.1), edge);
  lip.position.set(cx, topY - 0.02, z1 + 0.02);
  lip.receiveShadow = true;
  group.add(lip);

  // ---- 角色站位：讲桌右侧、板前，面朝教室（+Z）----
  const heroPos = new THREE.Vector3(2.0, topY, backZ + 1.5);
  const heroYaw = 0.28;

  // ---- 镜头：站在讲台正前方略偏右，让角色落在画面左侧三分之一处 ----
  // 仰角约 8°，这样角色全身和整块黑板都在画面内。
  const camX = heroPos.x + 1.83;
  const camPos = new THREE.Vector3(camX, base + 1.9, backZ + 6.5);
  const look = new THREE.Vector3(camX, base + 1.9 + 6.5 * Math.tan((8 * Math.PI) / 180), backZ + 0.245);

  return { group, heroPos, heroYaw, camPos, look, topY };
}
