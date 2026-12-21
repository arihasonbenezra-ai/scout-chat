export const roleCases = [
  {
    role:'Senior Software Engineer',family:'Engineering', dimensions:['Technical judgment','Scope'],
    turns:[
      ['What did you own?', 'I led the checkout reliability project on the payments team last spring.'],
      ['What was the scale?', 'We served 400 requests per second for three storefronts.'],
      ['What options did you consider?', 'I chose a queue over inline retries because retries were multiplying traffic during outages.'],
      ['What surprised you?', 'A delayed acknowledgment caused duplicate orders in staging. I added an order ID check before processing each queued payment.'],
      ['How did you roll it out?', 'I routed one storefront through the queue first and compared its failures with the other two.'],
      ['What changed?', 'The queue reduced checkout failures from 3 percent to 1 percent over four weeks.']
    ]
  },
  {
    role:'Product Manager',family:'Product / Design / Ops',dimensions:['Decision quality','Cross-functional influence'],
    turns:[
      ['Describe a product decision.', 'I owned onboarding for the Atlas mobile team last quarter. I postponed a redesign to simplify account setup.'],
      ['Why?', 'I watched ten customer sessions and seven people stopped at the address form.'],
      ['Who disagreed?', 'Sales wanted the redesign for a demo. Engineering could only deliver one change.'],
      ['How did you resolve it?', 'I showed Sales the recordings and proposed a clickable prototype for the demo. Sales agreed and Engineering shipped the shorter form.'],
      ['What did you measure?', 'I compared signup completion in a randomized test over two weeks.'],
      ['What happened?', 'The shorter form raised signup completion from 52 percent to 65 percent.']
    ]
  },
  {
    role:'Account Executive',family:'Go-to-market',dimensions:['Metrics fluency','Customer insight'],
    turns:[
      ['What sales problem did you face?', 'I managed midmarket accounts in the Northeast last year. Our trials rarely converted.'],
      ['What did buyers tell you?', 'Three buyers told me their IT teams needed a security review before purchase.'],
      ['What did you change?', 'I moved the security review to the first week of the trial so buyers could finish procurement on time.'],
      ['Who else was involved?', 'Our solutions engineer answered technical questions while I coordinated procurement.'],
      ['What was the impact?', 'Moving the review earlier lifted trial conversion from 20 percent to 28 percent in one quarter.'],
      ['What would you improve?', 'I would track conversion separately for buyers with existing security approvals.']
    ]
  }
];

export function roleTranscript(fixture) {
  return [{role:'user',content:'Start the session now.'}, ...fixture.turns.flatMap(([question,answer])=>[
    {role:'assistant',content:question},{role:'user',content:answer}
  ])];
}
