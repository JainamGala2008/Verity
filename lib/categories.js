// Category definitions: the one category-specific question each checkpoint asks,
// and the list of parts/problems owners can pick from when something goes wrong.
// kind "subscription" means price is entered per year and cost-per-use comes from a count question.

const CATEGORIES = [
  {
    id: 'membership', label: 'Gym & memberships', kind: 'subscription',
    question: { id: 'count', text: 'How many times did you go in the last month?', type: 'number', unit: 'visit' },
    parts: ['Equipment', 'Crowding', 'Staff', 'Billing or cancelling', 'Hygiene'],
  },
  {
    id: 'course', label: 'Online courses', kind: 'subscription',
    question: { id: 'finished', text: 'Did you finish it?', type: 'choice', options: ['Finished it', 'Got halfway', 'Barely started'] },
    parts: ['Outdated content', 'No support', 'Platform problems', 'Certificate not valued'],
  },
  {
    id: 'app', label: 'Apps & streaming', kind: 'subscription',
    question: { id: 'count', text: 'Roughly how many days did you use it last month?', type: 'number', unit: 'day' },
    parts: ['Price went up', 'Features removed', 'Bugs', 'Billing or cancelling'],
  },
  {
    id: 'mattress', label: 'Mattresses', kind: 'durable',
    question: { id: 'sleep', text: 'Compared with before you had it, your sleep is…', type: 'choice', options: ['Better', 'About the same', 'Worse'] },
    parts: ['Sagging', 'Edge collapse', 'Sleeps hot', 'Smell', 'Cover tore'],
  },
  {
    id: 'kitchen', label: 'Kitchen appliances', kind: 'durable',
    question: { id: 'where', text: 'Where does it live right now?', type: 'choice', options: ['On the counter', 'In a cupboard', 'Somewhere forgotten'] },
    parts: ['Motor', 'Non-stick coating', 'Buttons or display', 'Lid or hinge', 'Power cable'],
  },
  {
    id: 'electronics', label: 'Phones, laptops & gadgets', kind: 'durable',
    question: { id: 'battery', text: 'How is the battery compared with day one?', type: 'choice', options: ['Like new', 'A bit worse', 'Much worse', 'No battery'] },
    parts: ['Battery', 'Hinge', 'Screen', 'Charging port', 'Keyboard', 'Speaker', 'Controller drift', 'Software updates stopped'],
  },
  {
    id: 'audio', label: 'Headphones & speakers', kind: 'durable',
    question: { id: 'reach', text: 'Do you still reach for these over anything else?', type: 'choice', options: ['Yes', 'Sometimes', 'No'] },
    parts: ['Battery', 'Ear cushions', 'Bluetooth', 'Charging case', 'Headband crack', 'Crackling sound'],
  },
  {
    id: 'home', label: 'Home appliances', kind: 'durable',
    question: { id: 'often', text: 'How often do you use it now?', type: 'choice', options: ['Every week', 'Now and then', 'Hardly ever'] },
    parts: ['Battery', 'Motor', 'Pulsing or cutting out', 'Filter', 'Buttons or trigger'],
  },
  {
    id: 'fitness', label: 'Fitness equipment', kind: 'durable',
    question: { id: 'count', text: 'How many times did you use it in the last month?', type: 'number', unit: 'workout' },
    parts: ['Seat or frame', 'Screen', 'Resistance or motor', 'Subscription price', 'Noise'],
  },
  {
    id: 'furniture', label: 'Furniture & chairs', kind: 'durable',
    question: { id: 'comfort', text: 'Still comfortable after a long day?', type: 'choice', options: ['Yes', 'Mostly', 'No'] },
    parts: ['Gas lift', 'Fabric or foam', 'Wheels', 'Armrest', 'Wobble'],
  },
  {
    id: 'other', label: 'Something else', kind: 'durable',
    question: null,
    parts: ['Broke', 'Wore out', 'Stopped working', 'Other'],
  },
];

const byId = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));
const getCategory = (id) => byId[id] || byId.other;

module.exports = { CATEGORIES, getCategory };
