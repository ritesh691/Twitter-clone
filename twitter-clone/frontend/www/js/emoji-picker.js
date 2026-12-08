const emojiCategories = [
  {
    name: 'Smileys',
    icon: '😀',
    items: [
      ['😀', 'grinning face', 'happy smile'],
      ['😃', 'grinning face with big eyes', 'happy smile'],
      ['😄', 'grinning face with smiling eyes', 'happy smile'],
      ['😁', 'beaming face', 'happy smile'],
      ['😆', 'grinning squinting face', 'laugh'],
      ['😅', 'grinning face with sweat', 'nervous laugh'],
      ['😂', 'face with tears of joy', 'laugh cry'],
      ['🤣', 'rolling on the floor laughing', 'rofl'],
      ['🙂', 'slightly smiling face', 'smile'],
      ['🙃', 'upside-down face', 'silly'],
      ['😉', 'winking face', 'wink'],
      ['😊', 'smiling face with smiling eyes', 'blush happy'],
      ['🥰', 'smiling face with hearts', 'love'],
      ['😍', 'smiling face with heart-eyes', 'love'],
      ['🤩', 'star-struck', 'excited'],
      ['😘', 'face blowing a kiss', 'love'],
      ['😋', 'face savoring food', 'yummy'],
      ['😛', 'face with tongue', 'playful'],
      ['😜', 'winking face with tongue', 'playful'],
      ['🤔', 'thinking face', 'think'],
      ['🤗', 'hugging face', 'hug'],
      ['😎', 'smiling face with sunglasses', 'cool'],
      ['😭', 'loudly crying face', 'sad cry'],
      ['😡', 'enraged face', 'angry mad'],
      ['😴', 'sleeping face', 'tired'],
      ['🤯', 'exploding head', 'shocked mind blown'],
      ['🤢', 'nauseated face', 'sick'],
      ['🥳', 'partying face', 'celebrate'],
      ['🤫', 'shushing face', 'quiet'],
      ['🫠', 'melting face', 'hot embarrassed'],
    ],
  },
  {
    name: 'People',
    icon: '👋',
    items: [
      ['👋', 'waving hand', 'hello bye'],
      ['🤚', 'raised back of hand', 'stop'],
      ['🖐️', 'hand with fingers splayed', 'stop'],
      ['✋', 'raised hand', 'stop high five'],
      ['🫶', 'heart hands', 'love'],
      ['👌', 'OK hand', 'okay'],
      ['✌️', 'victory hand', 'peace'],
      ['🤞', 'crossed fingers', 'luck'],
      ['🤟', 'love-you gesture', 'love'],
      ['🤘', 'sign of the horns', 'rock'],
      ['🤙', 'call me hand', 'phone'],
      ['👏', 'clapping hands', 'applause'],
      ['🙌', 'raising hands', 'celebrate'],
      ['👐', 'open hands', 'hug'],
      ['🙏', 'folded hands', 'please thanks pray'],
      ['💪', 'flexed biceps', 'strong'],
      ['👶', 'baby', 'child'],
      ['🧑', 'person', 'adult'],
      ['👩', 'woman', 'adult'],
      ['👨', 'man', 'adult'],
      ['🧑‍💻', 'technologist', 'computer work'],
      ['🧑‍🎓', 'student', 'graduate'],
      ['🧑‍🚀', 'astronaut', 'space'],
      ['🧑‍🍳', 'cook', 'chef food'],
    ],
  },
  {
    name: 'Animals',
    icon: '🐻',
    items: [
      ['🐶', 'dog face', 'puppy pet'],
      ['🐱', 'cat face', 'kitten pet'],
      ['🐭', 'mouse face', 'animal'],
      ['🐹', 'hamster', 'pet'],
      ['🐰', 'rabbit face', 'bunny'],
      ['🦊', 'fox', 'animal'],
      ['🐻', 'bear', 'animal'],
      ['🐼', 'panda', 'animal'],
      ['🐨', 'koala', 'animal'],
      ['🐯', 'tiger face', 'animal'],
      ['🦁', 'lion', 'animal'],
      ['🐮', 'cow face', 'animal'],
      ['🐷', 'pig face', 'animal'],
      ['🐸', 'frog', 'animal'],
      ['🐵', 'monkey face', 'animal'],
      ['🙈', 'see-no-evil monkey', 'monkey'],
      ['🙉', 'hear-no-evil monkey', 'monkey'],
      ['🙊', 'speak-no-evil monkey', 'monkey'],
      ['🐔', 'chicken', 'bird'],
      ['🐧', 'penguin', 'bird'],
      ['🐝', 'honeybee', 'bee insect'],
      ['🦋', 'butterfly', 'insect'],
      ['🐢', 'turtle', 'animal'],
      ['🐬', 'dolphin', 'ocean'],
      ['🐳', 'spouting whale', 'ocean'],
      ['🦄', 'unicorn', 'fantasy'],
      ['🐘', 'elephant', 'animal'],
      ['🦖', 'T-Rex', 'dinosaur'],
    ],
  },
  {
    name: 'Food',
    icon: '🍕',
    items: [
      ['🍏', 'green apple', 'fruit'],
      ['🍎', 'red apple', 'fruit'],
      ['🍐', 'pear', 'fruit'],
      ['🍊', 'tangerine', 'orange fruit'],
      ['🍋', 'lemon', 'fruit'],
      ['🍌', 'banana', 'fruit'],
      ['🍉', 'watermelon', 'fruit'],
      ['🍇', 'grapes', 'fruit'],
      ['🍓', 'strawberry', 'fruit'],
      ['🫐', 'blueberries', 'fruit'],
      ['🍒', 'cherries', 'fruit'],
      ['🍑', 'peach', 'fruit'],
      ['🥭', 'mango', 'fruit'],
      ['🍍', 'pineapple', 'fruit'],
      ['🥝', 'kiwi fruit', 'fruit'],
      ['🍅', 'tomato', 'vegetable'],
      ['🥑', 'avocado', 'vegetable'],
      ['🥕', 'carrot', 'vegetable'],
      ['🌽', 'ear of corn', 'vegetable'],
      ['🍔', 'hamburger', 'burger'],
      ['🍟', 'french fries', 'fast food'],
      ['🍕', 'pizza', 'fast food'],
      ['🌭', 'hot dog', 'fast food'],
      ['🍿', 'popcorn', 'snack'],
      ['🍩', 'doughnut', 'dessert'],
      ['🍪', 'cookie', 'dessert'],
      ['🎂', 'birthday cake', 'dessert'],
      ['☕', 'hot beverage', 'coffee'],
      ['🍵', 'teacup without handle', 'tea'],
      ['🧋', 'bubble tea', 'drink'],
    ],
  },
  {
    name: 'Travel',
    icon: '✈️',
    items: [
      ['🚗', 'automobile', 'car'],
      ['🚕', 'taxi', 'car'],
      ['🚌', 'bus', 'vehicle'],
      ['🏎️', 'racing car', 'vehicle'],
      ['🚓', 'police car', 'vehicle'],
      ['🚑', 'ambulance', 'vehicle'],
      ['🚒', 'fire engine', 'vehicle'],
      ['🚲', 'bicycle', 'bike'],
      ['🛵', 'motor scooter', 'vehicle'],
      ['🚂', 'locomotive', 'train'],
      ['🚆', 'train', 'railway'],
      ['✈️', 'airplane', 'flight'],
      ['🛫', 'airplane departure', 'flight'],
      ['🛬', 'airplane arrival', 'flight'],
      ['🚀', 'rocket', 'space'],
      ['🛸', 'flying saucer', 'ufo space'],
      ['🚁', 'helicopter', 'flight'],
      ['🚢', 'ship', 'boat'],
      ['⛵', 'sailboat', 'boat'],
      ['🏠', 'house', 'home'],
      ['🏖️', 'beach with umbrella', 'vacation'],
      ['🗽', 'Statue of Liberty', 'landmark'],
      ['🗼', 'Tokyo Tower', 'landmark'],
      ['🗻', 'Mount Fuji', 'mountain'],
      ['🌋', 'volcano', 'mountain'],
      ['🗺️', 'world map', 'travel'],
      ['🧭', 'compass', 'direction'],
      ['🏕️', 'camping', 'outdoors'],
    ],
  },
  {
    name: 'Activities',
    icon: '⚽',
    items: [
      ['⚽', 'soccer ball', 'football sport'],
      ['🏀', 'basketball', 'sport'],
      ['🏈', 'american football', 'sport'],
      ['⚾', 'baseball', 'sport'],
      ['🎾', 'tennis', 'sport'],
      ['🏐', 'volleyball', 'sport'],
      ['🏉', 'rugby football', 'sport'],
      ['🥏', 'flying disc', 'frisbee sport'],
      ['🎱', 'pool 8 ball', 'billiards'],
      ['🏓', 'ping pong', 'table tennis'],
      ['🏸', 'badminton', 'sport'],
      ['🏒', 'ice hockey', 'sport'],
      ['🥊', 'boxing glove', 'sport'],
      ['🎯', 'bullseye', 'target'],
      ['⛳', 'flag in hole', 'golf'],
      ['🎣', 'fishing pole', 'fish'],
      ['🎮', 'video game', 'gaming'],
      ['🕹️', 'joystick', 'gaming'],
      ['🎲', 'game die', 'dice'],
      ['🎨', 'artist palette', 'art painting'],
      ['🎭', 'performing arts', 'theater'],
      ['🎤', 'microphone', 'singing music'],
      ['🎧', 'headphone', 'music'],
      ['🎸', 'guitar', 'music'],
      ['🎹', 'musical keyboard', 'piano music'],
      ['🥁', 'drum', 'music'],
      ['🏆', 'trophy', 'award'],
      ['🥇', 'first place medal', 'gold winner'],
      ['🎉', 'party popper', 'celebration'],
      ['🎊', 'confetti ball', 'celebration'],
    ],
  },
  {
    name: 'Objects',
    icon: '💡',
    items: [
      ['📱', 'mobile phone', 'technology'],
      ['💻', 'laptop', 'computer technology'],
      ['⌨️', 'keyboard', 'computer'],
      ['🖥️', 'desktop computer', 'technology'],
      ['🖨️', 'printer', 'technology'],
      ['🖱️', 'computer mouse', 'technology'],
      ['💾', 'floppy disk', 'save'],
      ['💿', 'optical disk', 'cd'],
      ['📷', 'camera', 'photo'],
      ['📸', 'camera with flash', 'photo'],
      ['🎥', 'movie camera', 'video'],
      ['📺', 'television', 'tv'],
      ['🔋', 'battery', 'power'],
      ['🔌', 'electric plug', 'power'],
      ['💡', 'light bulb', 'idea'],
      ['🔦', 'flashlight', 'light'],
      ['📚', 'books', 'reading'],
      ['📖', 'open book', 'reading'],
      ['📝', 'memo', 'note writing'],
      ['✏️', 'pencil', 'writing'],
      ['📌', 'pushpin', 'pin'],
      ['📎', 'paperclip', 'office'],
      ['🔒', 'locked', 'security'],
      ['🔑', 'key', 'lock'],
      ['💰', 'money bag', 'cash'],
      ['💳', 'credit card', 'payment'],
      ['🎁', 'wrapped gift', 'present'],
      ['🛒', 'shopping cart', 'store'],
    ],
  },
  {
    name: 'Symbols',
    icon: '❤️',
    items: [
      ['❤️', 'red heart', 'love'],
      ['🧡', 'orange heart', 'love'],
      ['💛', 'yellow heart', 'love'],
      ['💚', 'green heart', 'love'],
      ['💙', 'blue heart', 'love'],
      ['💜', 'purple heart', 'love'],
      ['🖤', 'black heart', 'love'],
      ['🤍', 'white heart', 'love'],
      ['💔', 'broken heart', 'sad love'],
      ['💕', 'two hearts', 'love'],
      ['💞', 'revolving hearts', 'love'],
      ['💯', 'hundred points', 'perfect'],
      ['✅', 'check mark button', 'yes done'],
      ['❌', 'cross mark', 'no'],
      ['⚠️', 'warning', 'caution'],
      ['🚫', 'prohibited', 'no forbidden'],
      ['⭐', 'star', 'favorite'],
      ['🌟', 'glowing star', 'sparkle'],
      ['🔥', 'fire', 'hot'],
      ['✨', 'sparkles', 'magic'],
      ['💤', 'zzz', 'sleep'],
      ['♻️', 'recycling symbol', 'recycle'],
      ['🔔', 'bell', 'notification'],
      ['🔕', 'bell with slash', 'mute'],
      ['♠️', 'spade suit', 'card'],
      ['♣️', 'club suit', 'card'],
      ['♥️', 'heart suit', 'card'],
      ['♦️', 'diamond suit', 'card'],
      ['©️', 'copyright', 'symbol'],
      ['™️', 'trade mark', 'symbol'],
    ],
  },
  {
    name: 'Flags',
    icon: '🏳️',
    items: [],
  },
];

const emojiCategoryByUnicodeGroup = new Map([
  ['Smileys & Emotion', 'Smileys'],
  ['People & Body', 'People'],
  ['Component', 'People'],
  ['Animals & Nature', 'Animals'],
  ['Food & Drink', 'Food'],
  ['Travel & Places', 'Travel'],
  ['Activities', 'Activities'],
  ['Objects', 'Objects'],
  ['Symbols', 'Symbols'],
  ['Flags', 'Flags'],
]);
const emojiCategoryByName = new Map(emojiCategories.map((category) => [category.name, category]));
const knownEmojis = new Set(emojiCategories.flatMap((category) => category.items.map(([emoji]) => emoji)));
const unicodeEmojiData = window.TWITTER_CLONE_EMOJI_DATA;

if (Array.isArray(unicodeEmojiData)) {
  unicodeEmojiData.forEach(([group, emoji, name]) => {
    const category = emojiCategoryByName.get(emojiCategoryByUnicodeGroup.get(group));
    if (!category || knownEmojis.has(emoji)) return;
    category.items.push([emoji, name, '']);
    knownEmojis.add(emoji);
  });
} else {
  console.error('[emoji-picker] Unicode emoji data failed to load; using the built-in emoji list.');
}

const emojiPicker = document.createElement('section');
emojiPicker.id = 'emoji-picker';
emojiPicker.className = 'emoji-picker hidden';
emojiPicker.setAttribute('role', 'dialog');
emojiPicker.setAttribute('aria-label', 'Emoji picker');
emojiPicker.setAttribute('aria-modal', 'false');

const pickerHeading = document.createElement('h2');
pickerHeading.id = 'emoji-picker-title';
pickerHeading.textContent = 'Choose an emoji';
emojiPicker.setAttribute('aria-labelledby', pickerHeading.id);

const emojiSearch = document.createElement('input');
emojiSearch.className = 'emoji-picker-search';
emojiSearch.type = 'search';
emojiSearch.placeholder = 'Search emojis';
emojiSearch.setAttribute('aria-label', 'Search emojis');
emojiSearch.autocomplete = 'off';

const categoryList = document.createElement('div');
categoryList.className = 'emoji-picker-categories';
categoryList.setAttribute('role', 'group');
categoryList.setAttribute('aria-label', 'Emoji categories');

const emojiGrid = document.createElement('div');
emojiGrid.className = 'emoji-picker-grid';
emojiGrid.setAttribute('role', 'group');
emojiGrid.setAttribute('aria-label', 'Smileys emojis');

emojiPicker.append(pickerHeading, emojiSearch, categoryList, emojiGrid);
document.body.appendChild(emojiPicker);

let activeEmojiCategory = emojiCategories[0].name;
let activeEmojiTrigger = null;
let activeEmojiInput = null;
const inputSelections = new WeakMap();
const categoryButtons = new Map();
const allEmojis = emojiCategories.flatMap((category) => category.items);
const EMOJI_PAGE_SIZE = 200;
let currentEmojiItems = [];
let visibleEmojiCount = 0;

function rememberEmojiSelection(input) {
  if (!input || input.selectionStart === null || input.selectionEnd === null) return;
  inputSelections.set(input, { start: input.selectionStart, end: input.selectionEnd });
}

document.querySelectorAll('.emoji-picker-trigger').forEach((trigger) => {
  const input = document.getElementById(trigger.dataset.emojiTarget);
  if (!input) return;
  ['click', 'input', 'keyup', 'select', 'focus'].forEach((eventName) => {
    input.addEventListener(eventName, () => rememberEmojiSelection(input));
  });
});

function appendEmojiPage() {
  const page = currentEmojiItems.slice(visibleEmojiCount, visibleEmojiCount + EMOJI_PAGE_SIZE);
  page.forEach(([emoji, name]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'emoji-option';
    button.textContent = emoji;
    button.title = name;
    button.setAttribute('aria-label', name);
    button.addEventListener('click', () => insertEmoji(emoji));
    emojiGrid.appendChild(button);
  });
  visibleEmojiCount += page.length;

  if (visibleEmojiCount < currentEmojiItems.length) {
    const moreButton = document.createElement('button');
    moreButton.type = 'button';
    moreButton.className = 'emoji-load-more';
    moreButton.textContent = 'Show more emojis';
    moreButton.addEventListener('click', (event) => {
      event.stopPropagation();
      moreButton.remove();
      appendEmojiPage();
    });
    emojiGrid.appendChild(moreButton);
  }
}

function renderEmojiGrid() {
  const query = emojiSearch.value.trim().toLocaleLowerCase();
  currentEmojiItems = query
    ? allEmojis.filter(([emoji, name, keywords]) => `${emoji} ${name} ${keywords}`.toLocaleLowerCase().includes(query))
    : emojiCategories.find((category) => category.name === activeEmojiCategory).items;

  categoryButtons.forEach((button, name) => {
    button.setAttribute('aria-pressed', String(!query && name === activeEmojiCategory));
  });
  emojiGrid.setAttribute('aria-label', query ? 'Search results' : `${activeEmojiCategory} emojis`);
  emojiGrid.replaceChildren();
  visibleEmojiCount = 0;

  if (!currentEmojiItems.length) {
    const empty = document.createElement('p');
    empty.className = 'emoji-picker-empty';
    empty.textContent = 'No emojis found.';
    emojiGrid.appendChild(empty);
    return;
  }

  appendEmojiPage();
}

function positionEmojiPicker() {
  if (emojiPicker.classList.contains('hidden') || !activeEmojiTrigger) return;
  const triggerRect = activeEmojiTrigger.getBoundingClientRect();
  const pickerRect = emojiPicker.getBoundingClientRect();
  const margin = 8;
  const left = Math.max(margin, Math.min(triggerRect.left, window.innerWidth - pickerRect.width - margin));
  const roomBelow = window.innerHeight - triggerRect.bottom - margin;
  const top = roomBelow >= pickerRect.height || triggerRect.top < pickerRect.height
    ? Math.min(window.innerHeight - pickerRect.height - margin, triggerRect.bottom + margin)
    : Math.max(margin, triggerRect.top - pickerRect.height - margin);
  emojiPicker.style.left = `${left}px`;
  emojiPicker.style.top = `${Math.max(margin, top)}px`;
}

function closeEmojiPicker(returnFocus = false) {
  emojiPicker.classList.add('hidden');
  if (activeEmojiTrigger) activeEmojiTrigger.setAttribute('aria-expanded', 'false');
  const triggerToFocus = activeEmojiTrigger;
  activeEmojiTrigger = null;
  activeEmojiInput = null;
  if (returnFocus && triggerToFocus) triggerToFocus.focus();
}

function insertEmoji(emoji) {
  if (!activeEmojiInput) return;
  const input = activeEmojiInput;
  const selection = inputSelections.get(input) || { start: input.selectionStart, end: input.selectionEnd };
  const start = Math.max(0, Math.min(selection.start, input.value.length));
  const end = Math.max(start, Math.min(selection.end, input.value.length));
  const nextValue = `${input.value.slice(0, start)}${emoji}${input.value.slice(end)}`;

  closeEmojiPicker();
  if (input.maxLength >= 0 && nextValue.length > input.maxLength) {
    if (typeof showToast === 'function') showToast('This post is at the character limit.');
    input.focus();
    return;
  }

  input.value = nextValue;
  const cursor = start + emoji.length;
  input.focus();
  input.setSelectionRange(cursor, cursor);
  inputSelections.set(input, { start: cursor, end: cursor });
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

emojiCategories.forEach((category) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'emoji-category';
  button.textContent = `${category.icon} ${category.name}`;
  button.setAttribute('aria-pressed', 'false');
  button.addEventListener('click', () => {
    activeEmojiCategory = category.name;
    emojiSearch.value = '';
    renderEmojiGrid();
  });
  categoryButtons.set(category.name, button);
  categoryList.appendChild(button);
});

emojiSearch.addEventListener('input', renderEmojiGrid);

document.addEventListener('pointerdown', (event) => {
  const trigger = event.target.closest('.emoji-picker-trigger');
  if (!trigger) return;
  const input = document.getElementById(trigger.dataset.emojiTarget);
  rememberEmojiSelection(input);
});

document.addEventListener('click', (event) => {
  const trigger = event.target.closest('.emoji-picker-trigger');
  if (trigger) {
    if (activeEmojiTrigger === trigger) {
      closeEmojiPicker();
      return;
    }

    closeEmojiPicker();
    activeEmojiTrigger = trigger;
    activeEmojiInput = document.getElementById(trigger.dataset.emojiTarget);
    rememberEmojiSelection(activeEmojiInput);
    activeEmojiCategory = emojiCategories[0].name;
    emojiSearch.value = '';
    trigger.setAttribute('aria-expanded', 'true');
    renderEmojiGrid();
    emojiPicker.classList.remove('hidden');
    positionEmojiPicker();
    emojiSearch.focus({ preventScroll: true });
    return;
  }

  if (!emojiPicker.contains(event.target) && !emojiPicker.classList.contains('hidden')) {
    closeEmojiPicker();
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !emojiPicker.classList.contains('hidden')) {
    event.preventDefault();
    closeEmojiPicker(true);
  }
});

window.addEventListener('resize', positionEmojiPicker);
document.addEventListener('scroll', positionEmojiPicker, true);

renderEmojiGrid();
