import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: 'AIzaSyCU3lFTgfrDMaD9jwR7X7ivYPmGQh4VE1g',
  authDomain: 'supercards-tcg.firebaseapp.com',
  projectId: 'supercards-tcg',
  storageBucket: 'supercards-tcg.firebasestorage.app',
  messagingSenderId: '862316380615',
  appId: '1:862316380615:web:b3f28056ebc967673999e2',
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
