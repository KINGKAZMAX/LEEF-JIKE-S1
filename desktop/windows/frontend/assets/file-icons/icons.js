(() => {
  'use strict';

  const icons = {
    fig: { kind: 'fig', src: new URL('fig-file.png', document.currentScript.src).href },
    pdf: { kind: 'pdf', src: new URL('pdf-file.png', document.currentScript.src).href },
    word: { kind: 'word', src: new URL('word-file.png', document.currentScript.src).href }
  };

  const wordTypes = new Set([
    'doc', 'docx', 'docm', 'dot', 'dotx', 'dotm', 'word',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.template',
    'application/vnd.ms-word.document.macroenabled.12',
    'application/vnd.ms-word.template.macroenabled.12'
  ]);

  function forFile(file) {
    const name = file?.name?.trim();
    const extension = name ? name.match(/\.([^./\\]+)$/)?.[1] : file?.type?.trim();
    const type = extension?.toLowerCase();
    const kind = wordTypes.has(type) ? 'word' : type;
    return Object.hasOwn(icons, kind) ? icons[kind] : undefined;
  }

  window.LeefFileIcons = { forFile, isFig: file => forFile(file)?.kind === 'fig' };
})();
