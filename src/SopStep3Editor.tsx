import { useEffect, useRef } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { TableKit } from '@tiptap/extension-table';
import { Markdown } from '@tiptap/markdown';
import { Bold, Heading2, List, ListOrdered, Redo2, Undo2 } from 'lucide-react';

interface SopStep3EditorProps {
  value: string;
  onChange: (nextMarkdown: string) => void;
  disabled?: boolean;
  ariaLabel?: string;
}

export default function SopStep3Editor({
  value,
  onChange,
  disabled = false,
  ariaLabel = 'SOP visual editor',
}: SopStep3EditorProps) {
  const lastMarkdownRef = useRef(value);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4] },
        link: {
          openOnClick: false,
          HTMLAttributes: {
            rel: 'noopener noreferrer',
            target: '_blank',
          },
        },
      }),
      TableKit.configure({
        table: { resizable: false },
      }),
      Markdown.configure({
        markedOptions: { gfm: true, breaks: false },
      }),
    ],
    content: value,
    contentType: 'markdown',
    editable: !disabled,
    editorProps: {
      attributes: {
        class: 'sop-tiptap-prosemirror',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': ariaLabel,
      },
    },
    onUpdate: ({ editor: instance, transaction }) => {
      if (!transaction.docChanged) return;
      const next = instance.getMarkdown();
      if (next !== lastMarkdownRef.current) {
        lastMarkdownRef.current = next;
        onChangeRef.current(next);
      }
    },
  });

  useEffect(() => {
    if (!editor) return;
    editor.setEditable(!disabled);
  }, [editor, disabled]);

  useEffect(() => {
    if (!editor) return;
    if (value !== lastMarkdownRef.current) {
      lastMarkdownRef.current = value;
      editor.commands.setContent(value, { contentType: 'markdown', emitUpdate: false });
    }
  }, [editor, value]);

  if (!editor) {
    return (
      <div className="sop-tiptap-loading" role="status">
        Loading visual editor…
      </div>
    );
  }

  return (
    <div className="sop-tiptap-wrapper">
      <div className="sop-tiptap-toolbar" role="toolbar" aria-label="Text formatting">
        <button
          type="button"
          className={`sop-toolbar-btn ${editor.isActive('heading', { level: 2 }) ? 'sop-toolbar-btn--active' : ''}`}
          aria-label="Heading"
          aria-pressed={editor.isActive('heading', { level: 2 })}
          title="Toggle section heading"
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
        >
          <Heading2 size={17} aria-hidden="true" />
          <span>Heading</span>
        </button>

        <button
          type="button"
          className={`sop-toolbar-btn ${editor.isActive('bold') ? 'sop-toolbar-btn--active' : ''}`}
          aria-label="Bold"
          aria-pressed={editor.isActive('bold')}
          title="Bold"
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().toggleBold().run()}
        >
          <Bold size={17} aria-hidden="true" />
          <span>Bold</span>
        </button>

        <button
          type="button"
          className={`sop-toolbar-btn ${editor.isActive('bulletList') ? 'sop-toolbar-btn--active' : ''}`}
          aria-label="Bullets"
          aria-pressed={editor.isActive('bulletList')}
          title="Bullet list"
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
        >
          <List size={17} aria-hidden="true" />
          <span>Bullets</span>
        </button>

        <button
          type="button"
          className={`sop-toolbar-btn ${editor.isActive('orderedList') ? 'sop-toolbar-btn--active' : ''}`}
          aria-label="Numbered list"
          aria-pressed={editor.isActive('orderedList')}
          title="Numbered list"
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
        >
          <ListOrdered size={17} aria-hidden="true" />
          <span>Numbered</span>
        </button>

        <span className="sop-toolbar-sep" aria-hidden="true" />

        <button
          type="button"
          className="sop-toolbar-btn"
          aria-label="Undo"
          title="Undo"
          disabled={disabled || !editor.can().undo()}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().undo().run()}
        >
          <Undo2 size={17} aria-hidden="true" />
          <span>Undo</span>
        </button>

        <button
          type="button"
          className="sop-toolbar-btn"
          aria-label="Redo"
          title="Redo"
          disabled={disabled || !editor.can().redo()}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().redo().run()}
        >
          <Redo2 size={17} aria-hidden="true" />
          <span>Redo</span>
        </button>
      </div>

      <div className="sop-tiptap-surface">
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
