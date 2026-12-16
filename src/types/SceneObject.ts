import * as THREE from "three";

export type SceneObject = {
  group: THREE.Group;
  update: (elapsed: number, delta: number) => void;
  dispose: () => void;
};
