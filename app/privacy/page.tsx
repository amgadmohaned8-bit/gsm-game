import type { Metadata } from "next";
import Link from "next/link";
import "../legal.css";

export const metadata: Metadata = {
  title: "Privacy Policy | GSM",
  description: "What GSM stores about you, where it is kept, and who can see it.",
};

/** The privacy page he approved on 12 December 2026, written to match what the game really stores. */
export default function PrivacyPage() {
  return (
    <main className="lg-page">
      <div className="lg-wrap">
        <Link className="lg-back" href="/game/myteams">&#8592; Back to the game</Link>

        <header className="lg-head">
          <span className="lg-kicker">GSM · Global Soccer Manager</span>
          <h1>Privacy Policy</h1>
          <p className="lg-stamp">Last updated 12 December 2026</p>
        </header>

        <div className="lg-body">
          <section>
            <h2>1. What the game stores</h2>
            <ul>
              <li><b>Your account:</b> your email address and your password. The password is stored hashed by the sign-in service; nobody, including the game&rsquo;s owner, can read it.</li>
              <li><b>Your career:</b> your manager name, your league, your club, your results, transfers, trophies, finances, your saved lineup and tactics, and your league membership.</li>
              <li><b>What you post:</b> your posts and stories, the pictures you attach to them, your comments and likes, and the tifos you upload for your stadium.</li>
              <li><b>The president&rsquo;s chat:</b> the messages you write to your club president, kept on your device and with your saved settings.</li>
              <li><b>On your device:</b> your sign-in session, your sound, display and alert preferences, your saved lineup and tactics, and which stories you have already watched. These live in your browser&rsquo;s local storage.</li>
            </ul>
          </section>

          <section>
            <h2>2. Where it is kept</h2>
            <p>
              The game runs on <b>Vercel</b> (the website) and keeps its data and uploaded pictures in
              <b> Supabase</b> (database and file storage). The pages load their fonts from Google Fonts, so
              Google receives the request your browser makes for them.
            </p>
          </section>

          <section>
            <h2>3. Who can see it</h2>
            <ul>
              <li>
                <b>The managers in your league</b> see your manager name, your club, your results, and the
                posts, stories, comments and likes you make in the shared feed.
              </li>
              <li>
                <b>The game&rsquo;s owner</b> can see the account list, including email addresses, from the
                game&rsquo;s admin screen, and can see every league in it.
              </li>
              <li>Nobody else. There are no adverts, no analytics trackers and no data sold or shared for marketing.</li>
            </ul>
          </section>

          <section>
            <h2>4. The president&rsquo;s answers</h2>
            <p>
              Your club president can answer with a language model. When he does, the message you typed and a
              summary of your save (your position, your last result, your next match, your squad and your
              money) are sent to the model provider to write the reply, and nothing else is sent. Without a
              model configured, he answers from the game&rsquo;s own lines and nothing leaves the game.
            </p>
          </section>

          <section>
            <h2>5. How long it is kept</h2>
            <p>
              Your account and career are kept while your account exists. Resetting your career from Settings
              deletes your matches, cup, transfers and balance; your profile and trophies stay. Leaving a
              league removes your place in it, not your career.
            </p>
          </section>

          <section>
            <h2>6. Your choices</h2>
            <ul>
              <li>Delete any post or story you made, from the feed itself.</li>
              <li>Reset your career, or leave a league, from Settings.</li>
              <li>
                Have your account and everything in it deleted: write to
                <a href="mailto:amgadmohaned8@gmail.com"> amgadmohaned8@gmail.com</a> from the email you signed
                up with, and it is deleted with its career, posts and pictures.
              </li>
            </ul>
          </section>

          <section>
            <h2>7. Younger players</h2>
            <p>
              GSM is a football game with no chat with strangers and no payments. If you are below the age your
              country sets for agreeing to this kind of service on your own, use it with a parent or guardian.
            </p>
          </section>

          <section>
            <h2>8. Changes and contact</h2>
            <p>
              If what the game stores changes, this page is updated with it. Questions about your data:
              <a href="mailto:amgadmohaned8@gmail.com"> amgadmohaned8@gmail.com</a>.
            </p>
          </section>
        </div>

        <p className="lg-foot">
          See also the <Link href="/terms">Terms of Use</Link>.
        </p>
      </div>
    </main>
  );
}
