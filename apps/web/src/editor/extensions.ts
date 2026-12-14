import { Extension, Mark, Node, mergeAttributes } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import Link from "@tiptap/extension-link";
import Image from "@tiptap/extension-image";
import { ReactNodeViewRenderer } from "@tiptap/react";
import { FootnoteView } from "./FootnoteView";

export const SceneBreak = Node.create({ name: "sceneBreak", group: "block", atom: true, selectable: true, parseHTML() { return [{ tag: "hr[data-scene-break]" }]; }, renderHTML({ HTMLAttributes }) { return ["hr", mergeAttributes(HTMLAttributes, { "data-scene-break": "true", class: "scene-break" })]; } });
export const Footnote = Node.create({ name: "footnote", group: "inline", inline: true, atom: true, selectable: true, addAttributes() { return { text: { default: "" } }; }, parseHTML() { return [{ tag: "span[data-footnote]" }]; }, renderHTML({ node, HTMLAttributes }) { return ["span", mergeAttributes(HTMLAttributes, { "data-footnote": "true", title: node.attrs.text, class: "footnote-marker" }), "[nota]"]; }, addNodeView() { return ReactNodeViewRenderer(FootnoteView); } });
export const EditorialNote = Mark.create({ name: "editorialNote", inclusive: false, addAttributes() { return { id: { default: null }, text: { default: "" } }; }, parseHTML() { return [{ tag: "mark[data-editorial-note]" }]; }, renderHTML({ mark, HTMLAttributes }) { return ["mark", mergeAttributes(HTMLAttributes, { "data-editorial-note": mark.attrs.id, "data-testid": "editorial-note-anchor", class: "editorial-note-anchor" }), 0]; } });
export const EditorialNodes = Extension.create({ name: "editorialNodes", addExtensions() { return [SceneBreak, Footnote, EditorialNote]; } });
export const editorExtensions = [StarterKit.configure({ link: false, underline: false }), Underline, Link.configure({ openOnClick: false, protocols: ["http", "https", "mailto"] }), Image.configure({ inline: false, allowBase64: false }), EditorialNodes];
export const editorNodeNames = ["doc", "paragraph", "heading", "blockquote", "bulletList", "orderedList", "listItem", "codeBlock", "horizontalRule", "image", "sceneBreak", "footnote", "text"] as const;
export const editorMarkNames = ["bold", "italic", "strike", "code", "link", "underline", "editorialNote"] as const;
