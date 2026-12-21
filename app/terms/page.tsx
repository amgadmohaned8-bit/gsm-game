import type { Metadata } from "next";
import Link from "next/link";
import "../legal.css";

export const metadata: Metadata = {
  title: "Terms of Use | GSM",
  description: "The rules of using GSM, the football manager game.",
};

/** The terms he approved on 12 December 2026, written in the game's own voice. */
export default function TermsPage() {
  return (
    <main className="lg-page">
      <div className="lg-wrap">
        <Link className="lg-back" href="/game/myteams">&#8592; Back to the game</Link>

        <header className="lg-head">
          <span className="lg-kicker">GSM · Global Soccer Manager</span>
          <h1>Terms of Use</h1>
          <p className="lg-stamp">Last updated 12 December 2026</p>
        </header>

        <div className="lg-body">
          <section>
            <h2>1. What GSM is</h2>
            <p>
              GSM is a free football manager game you play in a web browser. You take charge of a club,
              pick a league, and play one matchday at a time against the other managers in your league.
              Nothing in the game is real: clubs, players, results, money and competitions are part of a
              fictional career.
            </p>
          </section>

          <section>
            <h2>2. Your account</h2>
            <ul>
              <li>One account per person. You need a working email address to sign in.</li>
              <li>Keep your password to yourself. Anything done from your account is treated as done by you.</li>
              <li>
                Your manager name and club are visible to the managers who share a league with you, together
                with your results, your posts and your comments. Your email address is not shown to them.
              </li>
            </ul>
          </section>

          <section>
            <h2>3. Playing together</h2>
            <ul>
              <li>Play fair. Do not use bugs, scripts or multiple accounts to gain an advantage in a shared league.</li>
              <li>Keep what you post civil. No abuse, threats or content aimed at another manager as a person.</li>
              <li>
                The manager who created a league is its admin. He can rule on a result, and he can remove a
                manager from the league. Removing someone from a league does not delete their account or
                their career: their own club and history stay with them.
              </li>
            </ul>
          </section>

          <section>
            <h2>4. What you post</h2>
            <p>
              Posts, stories, comments and stadium tifos you upload stay yours. By uploading them you give
              the game permission to store them and show them inside the game, to the managers who can see
              your league. Only upload pictures you have the right to use.
            </p>
          </section>

          <section>
            <h2>5. No real money</h2>
            <p>
              GSM takes no payments. There is nothing to buy, no subscription, and no prize with a cash
              value. Every transfer fee, salary, bonus and prize in the game is a number in a fictional
              career.
            </p>
          </section>

          <section>
            <h2>6. Changes to the game and to results</h2>
            <p>
              The game is developed as it is played: rules, competitions, squads and screens can change
              between matchdays. A result can be corrected, a fixture can be replayed, and a decision taken
              by a league admin or by the game&rsquo;s owner stands. The season you are playing keeps its
              own schedule.
            </p>
          </section>

          <section>
            <h2>7. Availability</h2>
            <p>
              The game is offered as it is. It can be offline for a deploy, a database change or a fix, and
              it is not guaranteed to be free of faults. Keep your own copy of anything you would be sorry
              to lose.
            </p>
          </section>

          <section>
            <h2>8. Ending it</h2>
            <p>
              You can leave a shared league at any time from Settings, and you can reset your career from
              the same screen. To have your account and everything in it deleted, write to the address
              below from the email you signed up with.
            </p>
          </section>

          <section>
            <h2>9. Who runs the game</h2>
            <p>
              GSM is run privately by its owner, Mohaned Amgad. Questions about these terms, a result, or
              your account: <a href="mailto:amgadmohaned8@gmail.com">amgadmohaned8@gmail.com</a>.
            </p>
          </section>
        </div>

        <p className="lg-foot">
          See also the <Link href="/privacy">Privacy Policy</Link>, which says what the game stores about you.
        </p>
      </div>
    </main>
  );
}
