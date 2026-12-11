'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { BlockNoteSchema, defaultBlockSpecs } from '@blocknote/core';
import { ja } from '@blocknote/core/locales';
import { BlockNoteView } from '@blocknote/ariakit';
import { useCreateBlockNote } from '@blocknote/react';

import '@blocknote/core/fonts/inter.css';
import '@blocknote/ariakit/style.css';

const {
  audio: _audio,
  image: _image,
  video: _video,
  file: _file,
  ...textBlockSpecs
} = defaultBlockSpecs;
void [_audio, _image, _video, _file];

const textOnlySchema = BlockNoteSchema.create({ blockSpecs: textBlockSpecs });

type Props = {
  initialHTML: string;
  editable: boolean;
  onHTMLChange: (html: string) => void;
};

export default function CampusNoteBlockEditor({ initialHTML, editable, onHTMLChange }: Props) {
  const editor = useCreateBlockNote({ dictionary: ja, schema: textOnlySchema });
  const initialized = useRef(false);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    try {
      const blocks = editor.tryParseHTMLToBlocks(initialHTML || '<p><br></p>');
      editor.replaceBlocks(editor.document, blocks.length ? blocks : [{ type: 'paragraph' }]);
      initialized.current = true;
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : '既存メモをブロック形式へ変換できませんでした。');
    }
  }, [editor]);

  const handleChange = useCallback(() => {
    if (!initialized.current) return;
    try {
      onHTMLChange(editor.blocksToHTMLLossy(editor.document));
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'メモをHTMLへ変換できませんでした。');
    }
  }, [editor, onHTMLChange]);

  if (loadError) {
    return (
      <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs leading-5 text-rose-800">
        ブロックエディタを開けませんでした。従来エディタへ切り替えてください。{loadError}
      </div>
    );
  }

  return (
    <div className="campus-note-block-editor min-h-[48vh] rounded-xl border border-slate-200 bg-white px-2 py-3 sm:px-4">
      <BlockNoteView editor={editor} editable={editable} onChange={handleChange} theme="light" />
      <p className="mt-3 border-t border-slate-100 pt-2 text-[9px] text-slate-400">
        「/」でブロックメニューを開けます。ブロックの左側から移動・追加・削除できます。
      </p>
    </div>
  );
}
