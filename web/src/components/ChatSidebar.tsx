import { useEffect, useRef, useState } from 'react';
import { UserButton } from '@clerk/react';
import { EllipsisIcon, HeadsetIcon, PencilIcon, SettingsIcon, SquarePenIcon, Trash2Icon } from 'lucide-react';
import { Link } from 'react-router';
import { buttonVariants } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader,
  SidebarInput, SidebarMenu, SidebarMenuAction, SidebarMenuButton, SidebarMenuItem, SidebarMenuSkeleton, useSidebar,
} from '@/components/ui/sidebar';
import { useMe } from '../App';
import type { Conversation } from '../lib/api';
import ConfirmDialog from './ConfirmDialog';

type Props = {
  conversations: Conversation[];
  loading: boolean;
  activeId: string | undefined;
  onRename: (c: Conversation, title: string) => void;
  onDelete: (c: Conversation) => void;
};

/** Chat list. shadcn's Sidebar is a fixed column on desktop and a slide-in drawer on phones. */
export default function ChatSidebar({ conversations, loading, activeId, onRename, onDelete }: Props) {
  const me = useMe();
  const { setOpenMobile } = useSidebar();
  const [editingId, setEditingId] = useState<string | null>(null); // chat whose title is being edited
  const [draftTitle, setDraftTitle] = useState('');
  const renaming = useRef(false); // true while the menu closes because "Rename" was picked
  // Two states, not one, so the name stays readable while the dialog fades out
  const [toDelete, setToDelete] = useState<Conversation | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  // close the phone drawer after moving to another chat
  useEffect(() => { setOpenMobile(false); }, [activeId, setOpenMobile]);

  const startRename = (c: Conversation) => {
    renaming.current = true;
    setEditingId(c.id);
    setDraftTitle(c.title);
  };

  const saveRename = (c: Conversation) => {
    const title = draftTitle.trim();
    setEditingId(null);
    if (title && title !== c.title) onRename(c, title);
  };

  return (
    <Sidebar>
      <SidebarHeader className="h-14 flex-row items-center justify-between border-b px-4">
        <span className="font-semibold tracking-tight">HueDesk</span>
        {/* buttonVariants() is the shadcn button's look as class names, so this stays a real link */}
        <Link to="/" onClick={() => setOpenMobile(false)} className={buttonVariants({ size: 'sm' })}>
          <SquarePenIcon /> New chat
        </Link>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Your chats</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {loading && [0, 1, 2].map((n) => <SidebarMenuItem key={n}><SidebarMenuSkeleton /></SidebarMenuItem>)}
              {conversations.map((c) => (
                <SidebarMenuItem key={c.id}>
                  {c.id === editingId ? (
                    <SidebarInput
                      autoFocus
                      onFocus={(e) => e.currentTarget.select()} // select the old name so typing replaces it
                      value={draftTitle}
                      maxLength={120}
                      aria-label="Chat name"
                      onChange={(e) => setDraftTitle(e.target.value)}
                      onBlur={() => saveRename(c)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.currentTarget.blur(); // blur triggers saveRename
                        if (e.key === 'Escape') { e.stopPropagation(); setEditingId(null); } // don't close the drawer too
                      }}
                    />
                  ) : (
                    <>
                      <SidebarMenuButton isActive={c.id === activeId} render={<Link to={`/c/${c.id}`} />}>
                        {c.status === 'escalated' && <HeadsetIcon aria-label="With support team" />}
                        <span>{c.title}</span>
                      </SidebarMenuButton>
                      <DropdownMenu>
                        <DropdownMenuTrigger render={<SidebarMenuAction showOnHover aria-label={`Options for ${c.title}`} />}>
                          <EllipsisIcon />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                          align="start"
                          className="w-36"
                          // A closing menu puts focus back on its "…" button. After "Rename" that
                          // would steal focus from the text box and end the edit, so skip it then.
                          finalFocus={() => {
                            const skip = renaming.current;
                            renaming.current = false;
                            return !skip;
                          }}
                        >
                          <DropdownMenuItem onClick={() => startRename(c)}><PencilIcon /> Rename</DropdownMenuItem>
                          <DropdownMenuItem variant="destructive" onClick={() => { setToDelete(c); setConfirmOpen(true); }}>
                            <Trash2Icon /> Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </>
                  )}
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
            {!loading && conversations.length === 0 && <p className="px-3 py-2 text-sm text-muted-foreground">No conversations yet.</p>}
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="flex-row items-center gap-2 border-t p-3">
        <UserButton />
        <span className="min-w-0 flex-1 truncate text-sm">{me?.name ?? me?.email}</span>
        {me?.role === 'admin' && (
          <Link to="/admin" className={buttonVariants({ variant: 'ghost', size: 'sm' })}><SettingsIcon /> Admin</Link>
        )}
      </SidebarFooter>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`Delete "${toDelete?.title}"?`}
        description="It will be removed from your chat list."
        onConfirm={() => { if (toDelete) onDelete(toDelete); }}
      />
    </Sidebar>
  );
}
