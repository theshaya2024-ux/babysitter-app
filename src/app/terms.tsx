/** Terms of Use and Privacy. Public page: anyone can read it, before or after signing up. */
import { ReactNode } from 'react';
import { Text } from 'react-native';

import { TERMS_VERSION } from '@/lib/terms';
import { Card, H2, P, Screen } from '@/ui/kit';
import { colors, fonts } from '@/ui/theme';

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card style={{ gap: 8 }}>
      <H2>{title}</H2>
      {children}
    </Card>
  );
}

function Point({ children }: { children: ReactNode }) {
  return <Text style={{ fontFamily: fonts.body, fontSize: 15, lineHeight: 23, color: colors.text }}>• {children}</Text>;
}

export default function Terms() {
  return (
    <Screen title="Terms of Use" subtitle={`Babysitkinder.com · updated ${TERMS_VERSION}`}>
      <Card tone="gold" accent="gold" style={{ gap: 8 }}>
        <H2>The short version</H2>
        <P>Babysitkinder.com only helps families and babysitters find each other. We are not a babysitting agency, we do not employ the babysitters, and we are not responsible for anything that happens before, during or after a babysitting job. Families choose and supervise their own babysitter. Babysitters and their parents choose which jobs to take.</P>
      </Card>

      <Part title="1. What we are">
        <P>Babysitkinder.com (“we”, “us”) is an online service that lets families post babysitting jobs and lets babysitters in the same neighborhood accept them. We provide the app, send job offers and handle payments. That is all we do.</P>
        <Point>We are not a babysitting agency, employer, staffing company or school.</Point>
        <Point>Babysitters are independent. They are not our employees, agents or contractors, and we do not direct or supervise their work.</Point>
        <Point>Any babysitting arrangement is between the family and the babysitter (and, for a babysitter under 18, her parent).</Point>
      </Part>

      <Part title="2. No responsibility for what happens">
        <P>To the fullest extent the law allows, we are not responsible or liable for anything that happens because of a babysitting job or because people met through the app, including:</P>
        <Point>injury, illness, accident, death, or harm to any child, family member, babysitter or anyone else;</Point>
        <Point>damage to, or loss or theft of, any property;</Point>
        <Point>the behavior, actions, mistakes or failures of any family, babysitter or parent;</Point>
        <Point>a babysitter arriving late, leaving early or not coming, or a family cancelling;</Point>
        <Point>any information someone gives that turns out to be wrong.</Point>
        <P>You use Babysitkinder.com and arrange babysitting at your own risk. If our responsibility can’t be fully excluded by law, our total responsibility is limited to the fees we earned from you in the 3 months before the problem.</P>
      </Part>

      <Part title="3. Checks are limited">
        <P>We look at photo IDs to confirm names and ages. That is not a background check, criminal record check, reference check or a guarantee of anyone’s character, skills or safety. Families must decide for themselves whether a babysitter is right for their children, and should give clear instructions, emergency contacts and information about allergies or medical needs.</P>
      </Part>

      <Part title="4. Emergencies">
        <P>In an emergency, call 911 first. The app is not an emergency service and we cannot send help.</P>
      </Part>

      <Part title="5. Who can use the app">
        <Point>Families: adults 18 or older.</Point>
        <Point>Babysitters 18 or older may sign up themselves.</Point>
        <Point>Babysitters under 18 must be signed up by a parent or legal guardian, who agrees to these terms for her, receives her job updates and payments, and is responsible for her.</Point>
        <Point>You must give true information and keep your password private. We may pause or remove any account at any time.</Point>
      </Part>

      <Part title="6. Payments and the transaction fee">
        <Point>When a family books, the card may be held; it is charged only after the job is done.</Point>
        <Point>Each booking has a transaction fee of $3 per hour. It pays for card processing and for sending the pay to the babysitter’s bank. The family chooses whether to add it on top of the pay or take it out of the pay, and every job offer shows which.</Point>
        <Point>Payments are processed by Stripe. Any payment problem between a family and a babysitter is theirs to settle; we may help but are not required to.</Point>
      </Part>

      <Part title="7. If there is a problem">
        <P>You agree that you will not hold Babysitkinder.com, its owners or helpers responsible for claims arising from a babysitting job or from meeting someone through the app, and that you will cover our costs if a claim is brought against us because of something you did. If you have a complaint, contact us first and we will try to help.</P>
      </Part>

      <Part title="8. Privacy">
        <Point>We collect what you give us: names, phone, email, address, neighborhood, availability, pay, and ID photos.</Point>
        <Point>Your exact address is never shown to babysitters until a job is booked, and ID photos are seen only by our staff.</Point>
        <Point>We use your information only to run the service: matching jobs, sending alerts and processing payments. We do not sell it.</Point>
        <Point>You can delete your account in the app at any time (Account settings → Delete account).</Point>
      </Part>

      <Part title="9. Changes">
        <P>We may change these terms. If we do, we will update the date at the top; using the app after that means you accept the new terms. These terms are governed by the laws of the State of New York.</P>
      </Part>
    </Screen>
  );
}
