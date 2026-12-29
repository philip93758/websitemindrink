export const americasSlug = 'americas-before-columbus.html';

// Figure provenance for Episode 1.8. The two Codex Mendoza assets are Mindrink
// crops of the linked Bodleian folio images (CC BY 4.0); the crop is disclosed
// in each localized caption. The Metropolitan Museum asset is the public-domain
// object image, downscaled only. Los Bebedores (Cholula) keeps its linked
// caption text without an image while reproduction rights are unconfirmed.
export const americasFigures = {
  'codex-wedding': {
    file: 'codex-wedding-61r.jpg',
    record: 'https://commons.wikimedia.org/wiki/File:Bodl_Arch.Selden.A.1_roll113D_frame63.jpg',
    image: 'https://upload.wikimedia.org/wikipedia/commons/e/e3/Bodl_Arch.Selden.A.1_roll113D_frame63.jpg',
    sha256: '688b79ff1644000727c37ee9fbd8ba86b63c15a46d342b418ba77267add5961e',
    position: '1.1',
    crop: 'lower wedding panel',
  },
  'met-hand': {
    file: 'met-hand-beaker.jpg',
    record: 'https://www.metmuseum.org/art/collection/search/313289',
    image: 'https://images.metmuseum.org/CRDImages/ao/original/DP-33254-001.jpg',
    sha256: '2dec0e2513f3386914df54b760f8a0211666c1b4c6b4ecebeb85a898fb121b51',
    position: '1.2',
    crop: null,
  },
  'cholula': {
    file: null,
    record: 'https://www.mener.inah.gob.mx/archivos/17-1443626859.PDF#page=17',
    image: null,
    sha256: null,
    position: '2.2',
    crop: null,
  },
  'codex-pulque': {
    file: 'codex-pulque-70r.jpg',
    record: 'https://commons.wikimedia.org/wiki/File:Bodl_Arch.Selden.A.1_roll113D_frame72.jpg',
    image: 'https://upload.wikimedia.org/wikipedia/commons/e/e5/Bodl_Arch.Selden.A.1_roll113D_frame72.jpg',
    sha256: '34d77e986e1dd1fbaaac5646815b5bd66883b4e5c891e93e1b5bdfc4f33a6778',
    position: '2.3',
    crop: 'drinkers and looted chest vignette',
  },
};
