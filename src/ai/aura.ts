/**
 * The ready-made recordings of Deepgram's English voices, from https://api.deepgram.com/v1/models.
 * A browser is not allowed to ask for that list itself, so it is kept here. Playing one is free.
 */
const FILES: Record<string, string> = {
  amalthea: 'e5f50690fb8e1e2bcdd367290b7d268c495db202', andromeda: 'd6a7514b3b1c3dc48ed5d1d4baaa2bb73c41c59e', apollo: '2281ed81ae31472f9a5dbd0accdcb0dd828b273e',
  arcas: 'ddcdfd19ffa637aa4c8762f003f9908670bc3861', aries: 'ba6f9c9e3359beb54cdcb153d9ddfb1f26184c6c', asteria: '4a2382e03800ba300b891be8f4b749b2f0935c4c',
  athena: '64fed899c97ab8e5ddcfef5bef9e8adaef04c1f7', atlas: '4bc77f049399b72b11971cee63efe17a0942e4e3', aurora: '813332a569d18bd1041fb26d1f503fe4b9042451',
  callista: '6708b97fc33706293499bd65d7d43e6404674a3c', cora: '9d480fe946b8c4995db1fe60058432f122772f8e', cordelia: '48debe704e6432fd88904f7e59651ec16311ec83',
  delia: 'a8d8fe34f3896408ff1989f9cd37a6c4d63d1817', draco: '02f3523c47f49521c37ce03b78d166aeaf703bde', electra: '4ed83539b158003878f12c7b748258d89d3a87ef',
  harmonia: '4bd9bb399e470022e56bed26d3d175574b9a6167', helena: 'de806ec0ef7c09d838d6eabe8b47886a39ba2f53', hera: 'd31b232c29658b73d3d2e776b2909b957cb460e4',
  hermes: '45b252379088fa62c9de50fe57bd9b2aec5eb5ce', hyperion: '997c4cabfe0f2bd6fe09fa3b8aaafe05bb815c38', iris: '53f993f1f3ec020f5e1e0fd2c3faaa199beed152',
  janus: 'e3dd69021b81be052384f5ce96c76fa1cab0c0b6', juno: '13edcfcc1339af95c4bf054f7e2dd3be17fde576', jupiter: '17e56b3681e258325818b13b1c0b67cd4dc26d58',
  luna: '9b284985e709ca2e5839e35f119da537ef0b1b31', mars: '308470b81526c7271123f13e7a13ae055ce3d4ae', minerva: 'ae741031efa09c570b7f45feef55615bcf5ddf75',
  neptune: '66dfdf6b13be2c5d45878f70937c8dcdab698e96', odysseus: '5b1d6642271993dcd7948b899ac2f157072ab8c2', ophelia: '5ab5a5436fd3c668b8f88f964feb26f3f35f1731',
  orion: '9c98fdfb05214de2d5274908a7cd20aa080d508d', orpheus: '92f91c24288e8a229229cf6876aaeb5dcd655f3c', pandora: '0d2396968e2e73a7ff85e843fa4061f03c43e9a4',
  phoebe: '61c34319bf73072046d927f5863eb117c5c293de', pluto: '52f59787406510cc21fc2af13e65917506b06616', saturn: '22afa7dbf220c2c782fdedb250eebf1f7ceb013c',
  selene: 'cebe72725a11e7c576de3f851b53d71616371f2a', thalia: 'e8725b8d3ec0a0bd924c13c84aaeb3acaa0adaac', theia: '662085e396fa53bb888e492ec5453dde9bb22674',
  vesta: '8595c997fb3aa8bdd4b0de085f7f5f68422dc1be', zeus: 'b744984f936b70c1af8998911e1c166a843b4711',
};

export function auraSample(voice: string): string | undefined {
  const name = /^aura-2-([a-z]+)-en$/.exec(voice)?.[1];
  return name && Object.hasOwn(FILES, name) ? `https://cdn.sanity.io/files/0dsbfl6j/production/${FILES[name]}.wav` : undefined;
}
