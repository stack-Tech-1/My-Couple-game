"use client";

import { useEffect, useState, useTransition } from "react";
import { motion } from "framer-motion";
import { Button } from "@/design/Button";
import { toast } from "@/design/toast";
import { cn } from "@/lib/cn";
import { useRoom } from "@/lib/realtime/RoomProvider";
import { regenerateInvite } from "@/lib/room/actions";
import { markInviteSent, pushPublicKey } from "@/lib/invite/actions";
import { INVITE_TONES, inviteMessage, inviteUrl, whatsappLink, type InviteTone } from "@/lib/invite/messages";
import { currentSubscription, enablePush, pushSupport } from "@/lib/push/client";

function ago(iso: string): string {
  const mins = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (mins < 60) return mins === 1 ? "a minute ago" : `${mins} minutes ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return hours === 1 ? "an hour ago" : `${hours} hours ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

/**
 * The invite, for a room still waiting for someone: where it's got to (sent, opened, joined), a
 * ready message in three tones, WhatsApp first, and "tell me when they join".
 */
export function InvitePanel() {
  const { bundle } = useRoom();
  const room = bundle.room;
  const friends = room.kind === "friends";
  const seats = 8 - bundle.members.length;
  const [code, setCode] = useState(room.invite_code ?? "");
  const [tone, setTone] = useState<InviteTone>("sweet");
  const [origin, setOrigin] = useState("https://playamah.app");
  const [text, setText] = useState("");
  const [edited, setEdited] = useState(false);
  const [sent, setSent] = useState(!!room.invite_sent_at);
  const [pending, start] = useTransition();
  const link = inviteUrl(origin, code);
  const opened = room.invite_opened_at ?? null;
  const opens = room.invite_open_count ?? 0;

  useEffect(() => setOrigin(window.location.origin), []);
  // The message follows the tone and the code, unless they've written their own.
  useEffect(() => {
    if (!edited) setText(inviteMessage(tone, friends ? "friends" : "couple", link));
  }, [tone, link, friends, edited]);

  const didSend = () => {
    if (!sent) {
      setSent(true);
      void markInviteSent(room.id);
    }
  };

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      didSend();
      toast.success("Message copied.", "Paste it wherever they'll actually see it.");
    } catch {
      toast.error("Couldn't reach your clipboard.", link);
    }
  }

  async function share() {
    if (!navigator.share) return copy();
    try {
      await navigator.share({ text });
      didSend();
    } catch {
      // Share sheet closed: nothing to do.
    }
  }

  const headline = friends
    ? opens > 0
      ? `Your link has been opened ${opens === 1 ? "once" : `${opens} times`}.`
      : "Bring your people."
    : opened
      ? `Your invite was opened ${ago(opened)}.`
      : sent
        ? "Sent. Now they just have to tap it."
        : "Your room is ready. It's missing someone.";
  const note = friends
    ? "Up to eight in a friend room. The link keeps working until you make a new code, so only share it with people you want in."
    : opened
      ? "They've seen it but haven't joined yet. A quick message might do it."
      : "Send them the link, or read the code out loud. As soon as they join, the room locks to the two of you and this card disappears.";

  return (
    <section aria-labelledby="invite-h" className="mt-8 overflow-hidden rounded-[22px] border-[1.5px] border-line-strong bg-raised">
      <div className="p-6 sm:p-8">
        <p className="eyebrow text-accent-ink">{friends ? `${seats} ${seats === 1 ? "seat" : "seats"} left` : "One seat left"}</p>
        <h2 id="invite-h" className="display mt-3 text-[clamp(1.9rem,6vw,2.8rem)]">{headline}</h2>
        <p className="mt-3 max-w-xl text-muted">{note}</p>

        {!friends ? (
          <div className="mt-5 max-w-sm" aria-label={`Invite: sent ${sent ? "yes" : "not yet"}, opened ${opened ? "yes" : "not yet"}, joined not yet`} role="img">
            <div className="flex items-center gap-1.5">
              {[sent || !!opened, !!opened, false].map((on, i) => (
                <span key={i} className="contents">
                  {i > 0 ? <span className={cn("h-[3px] flex-1 rounded-full", on ? "bg-accent" : "bg-line")} /> : null}
                  <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 text-[0.7rem] font-extrabold", on ? "border-accent bg-accent text-on-accent" : "border-line text-muted")}>{on ? "✓" : i + 1}</span>
                </span>
              ))}
            </div>
            <div className="mt-1 flex justify-between text-[0.72rem] font-bold text-muted">
              <span>Sent</span>
              <span>Opened</span>
              <span>Joined</span>
            </div>
          </div>
        ) : null}

        <div className="mt-6 flex flex-wrap gap-2" role="radiogroup" aria-label="Message tone">
          {INVITE_TONES.map((t) => (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={tone === t.id}
              onClick={() => {
                setTone(t.id);
                setEdited(false);
              }}
              className={cn("rounded-full border-[1.5px] px-3.5 py-1.5 text-[0.85rem] font-bold", tone === t.id ? "border-fg bg-fg text-bg" : "border-line hover:border-line-strong")}
            >
              {t.label}
            </button>
          ))}
        </div>
        <label htmlFor="invite-text" className="sr-only">Your message</label>
        <textarea
          id="invite-text"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setEdited(true);
          }}
          rows={3}
          maxLength={400}
          className="mt-3 w-full max-w-xl resize-none rounded-[14px] border-[1.5px] border-line bg-sunk px-3.5 py-2.5 text-[0.92rem] leading-snug"
        />

        <div data-tour="invite" className="mt-4 flex flex-wrap items-center gap-3">
          <a
            href={whatsappLink(text)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={didSend}
            className="inline-flex h-12 items-center gap-2 rounded-full bg-[#1f7a46] px-6 font-bold text-white hover:bg-[#19683b]"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
              <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.4a.5.5 0 0 0 0-.5l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4 5.2 5.2 0 0 0 3.2.7 2.7 2.7 0 0 0 1.8-1.3 2.2 2.2 0 0 0 .2-1.3c-.1-.1-.3-.2-.5-.3Z" />
            </svg>
            Send on WhatsApp
          </a>
          <Button variant="outline" icon="link" onClick={share}>Share</Button>
          <Button variant="ghost" icon="copy" onClick={copy}>Copy</Button>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <p className="sr-only">Invite code: {code.split("").join(" ")}</p>
          <span className="text-[0.85rem] text-muted">Or read out the code:</span>
          <span aria-hidden className="flex gap-1">
            {code.split("").map((ch, i) => (
              <motion.span
                key={`${code}-${i}`}
                initial={{ rotateX: -90, opacity: 0 }}
                animate={{ rotateX: 0, opacity: 1 }}
                transition={{ delay: i * 0.05, type: "spring", stiffness: 300, damping: 20 }}
                className="display tabular flex h-9 w-7 items-center justify-center rounded-[6px] border-[1.5px] border-line-strong bg-bg text-[1.15rem]"
              >
                {ch}
              </motion.span>
            ))}
          </span>
          <Button
            variant="ghost"
            size="sm"
            icon="refresh"
            loading={pending}
            onClick={() =>
              start(async () => {
                const res = await regenerateInvite(room.id);
                if (res.ok) {
                  setCode(res.data);
                  toast.info("Fresh code.", "The old one no longer works.");
                } else toast.error(res.error);
              })
            }
          >
            New code
          </Button>
        </div>
      </div>
      <TellMeWhenTheyJoin friends={friends} />
    </section>
  );
}

/** Notifications, offered while waiting: the only way to tell them the moment someone joins. */
function TellMeWhenTheyJoin({ friends }: { friends: boolean }) {
  const [show, setShow] = useState(false);
  const [pending, start] = useTransition();
  useEffect(() => {
    if (pushSupport() !== "ok" || Notification.permission === "denied") return;
    void currentSubscription().then((s) => setShow(!s));
  }, []);
  if (!show) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-6 py-4 sm:px-8">
      <p className="text-[0.9rem]">
        <b>{friends ? "Tell me when people join" : "Tell me when they join"}</b>
        <span className="block text-muted">Turns on notifications. Change what you get any time in Settings.</span>
      </p>
      <Button
        variant="outline"
        size="sm"
        loading={pending}
        onClick={() =>
          start(async () => {
            const key = await pushPublicKey();
            if (!key) return void toast.error("Notifications aren't set up yet.");
            const res = await enablePush(key);
            if (res.ok) {
              setShow(false);
              toast.success("We'll tell you.", "The moment they're in.");
            } else if (res.reason === "denied") setShow(false);
          })
        }
      >
        Turn on
      </Button>
    </div>
  );
}
