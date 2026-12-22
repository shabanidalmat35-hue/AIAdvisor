import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';

const UserContext = createContext(null);

const STORAGE_KEYS = {
  profile: 'userProfile',
  hasCompletedOnboarding: 'hasCompletedOnboarding',
  interests: 'userInterests',
  skills: 'userSkills',
  goals: 'userGoals',
  finance: 'userFinance',
};

const EXPENSE_COLORS = ['#2563EB', '#F59E0B', '#10B981', '#8B5CF6', '#EF4444', '#06B6D4'];
const EMPTY_PROFILE = {
  name: '',
  username: '',
  location: '',
  memberSince: '',
  summary: {
    financialHealth: 'Not started',
    savingsRate: 0,
    topGoal: 'Set your goals',
    riskLevel: 'Unknown',
  },
  stats: [],
};

const EMPTY_FINANCE = {
  income: 0,
  expenses: 0,
  savings: 0,
  currency: 'USD',
  categories: [],
};

function addCategoryPercents(categories) {
  const total = categories.reduce((sum, category) => sum + Number(category.amount || 0), 0);

  return categories.map((category) => ({
    ...category,
    amount: Number(category.amount || 0),
    percent: total > 0 ? Math.round((Number(category.amount || 0) / total) * 100) : 0,
  }));
}

function normalizeFinance(finance) {
  const categories = addCategoryPercents(finance.categories || []);
  const expenses = categories.reduce((sum, category) => sum + category.amount, 0);

  return {
    ...finance,
    income: Number(finance.income || 0),
    savings: Number(finance.savings || 0),
    expenses,
    categories,
  };
}

export function UserProvider({ children }) {
  const [hasCompletedOnboarding, setHasCompletedOnboarding] = useState(false);
  const [profile, setProfile] = useState(EMPTY_PROFILE);
  const [finance, setFinance] = useState(normalizeFinance(EMPTY_FINANCE));
  const [interests, setInterests] = useState('');
  const [skills, setSkills] = useState('');
  const [goals, setGoals] = useState('');
  const [advisorResults, setAdvisorResults] = useState(null);
  const [isReady, setIsReady] = useState(false);
  // Stays false if loading fails, so saved data is never overwritten with blanks.
  const [canSave, setCanSave] = useState(false);

  useEffect(() => {
    async function loadStoredData() {
      try {
        const [
          storedProfile,
          storedInterests,
          storedSkills,
          storedGoals,
          storedOnboarding,
          storedFinance,
        ] = await Promise.all([
          AsyncStorage.getItem(STORAGE_KEYS.profile),
          AsyncStorage.getItem(STORAGE_KEYS.interests),
          AsyncStorage.getItem(STORAGE_KEYS.skills),
          AsyncStorage.getItem(STORAGE_KEYS.goals),
          AsyncStorage.getItem(STORAGE_KEYS.hasCompletedOnboarding),
          AsyncStorage.getItem(STORAGE_KEYS.finance),
        ]);

        if (storedProfile) {
          setProfile(JSON.parse(storedProfile));
        }

        // Remove passwords saved by earlier versions.
        AsyncStorage.removeItem('registeredCredentials');

        if (storedInterests) {
          setInterests(storedInterests);
        }

        if (storedSkills) {
          setSkills(storedSkills);
        }

        if (storedGoals) {
          setGoals(storedGoals);
        }

        if (storedOnboarding === 'true') {
          setHasCompletedOnboarding(true);
        }

        if (storedFinance) {
          setFinance(normalizeFinance(JSON.parse(storedFinance)));
        }

        setCanSave(true);
      } catch (error) {
        console.warn('Failed to load stored user data', error);
      } finally {
        setIsReady(true);
      }
    }

    loadStoredData();
  }, []);

  useEffect(() => {
    if (!canSave) return;
    AsyncStorage.multiSet([
      [STORAGE_KEYS.profile, JSON.stringify(profile)],
      [STORAGE_KEYS.finance, JSON.stringify(finance)],
      [STORAGE_KEYS.interests, interests],
      [STORAGE_KEYS.skills, skills],
      [STORAGE_KEYS.goals, goals],
    ]).catch((error) => console.warn('Failed to save user data', error));
  }, [canSave, profile, finance, interests, skills, goals]);

  function logout() {
    setHasCompletedOnboarding(false);
    setAdvisorResults(null);
    AsyncStorage.setItem(STORAGE_KEYS.hasCompletedOnboarding, 'false');
  }

  function normalizeUsername(value) {
    return value.trim().replace(/^@/, '').toLowerCase();
  }

  function completeOnboarding({ name, username, location, interests: nextInterests, skills: nextSkills, goals: nextGoals }) {
    const normalizedUsername = normalizeUsername(username);

    const newProfile = {
      ...EMPTY_PROFILE,
      name: name.trim(),
      username: normalizedUsername,
      location: location.trim(),
      memberSince: new Date().getFullYear().toString(),
      summary: {
        ...EMPTY_PROFILE.summary,
        topGoal: nextGoals.trim() || EMPTY_PROFILE.summary.topGoal,
      },
    };

    setProfile(newProfile);
    setFinance(normalizeFinance(EMPTY_FINANCE));
    setAdvisorResults(null);
    setInterests(nextInterests.trim());
    setSkills(nextSkills.trim());
    setGoals(nextGoals.trim());
    setHasCompletedOnboarding(true);

    AsyncStorage.setItem(STORAGE_KEYS.hasCompletedOnboarding, 'true');
    AsyncStorage.setItem(STORAGE_KEYS.profile, JSON.stringify(newProfile));
    AsyncStorage.setItem(STORAGE_KEYS.interests, nextInterests.trim());
    AsyncStorage.setItem(STORAGE_KEYS.skills, nextSkills.trim());
    AsyncStorage.setItem(STORAGE_KEYS.goals, nextGoals.trim());
  }

  function login({ username }) {
    if (!profile.username || profile.username !== normalizeUsername(username)) {
      return false;
    }

    setHasCompletedOnboarding(true);
    AsyncStorage.setItem(STORAGE_KEYS.hasCompletedOnboarding, 'true');
    return true;
  }

  function updateProfile(updates) {
    const username = normalizeUsername(updates.username || '') || profile.username;
    setProfile((currentProfile) => ({ ...currentProfile, ...updates, username }));
  }

  function updateFinance(updates) {
    setFinance((currentFinance) => normalizeFinance({
      ...currentFinance,
      ...updates,
    }));
  }

  function addExpenseCategory({ name, amount }) {
    const parsedAmount = Number(amount);
    if (!name.trim() || Number.isNaN(parsedAmount) || parsedAmount <= 0) {
      return false;
    }

    setFinance((currentFinance) => {
      const nextIndex = currentFinance.categories.length;
      return normalizeFinance({
        ...currentFinance,
        categories: [
          ...currentFinance.categories,
          {
            id: Date.now().toString(),
            name: name.trim(),
            amount: parsedAmount,
            percent: 0,
            icon: 'cash-outline',
            color: EXPENSE_COLORS[nextIndex % EXPENSE_COLORS.length],
          },
        ],
      });
    });

    return true;
  }

  function updateExpenseCategory(categoryId, { name, amount }) {
    const parsedAmount = Number(amount);
    if (!name.trim() || !(parsedAmount > 0)) {
      return false;
    }

    setFinance((currentFinance) => normalizeFinance({
      ...currentFinance,
      categories: currentFinance.categories.map((category) =>
        category.id === categoryId ? { ...category, name: name.trim(), amount: parsedAmount } : category
      ),
    }));
    return true;
  }

  function removeExpenseCategory(categoryId) {
    setFinance((currentFinance) => normalizeFinance({
      ...currentFinance,
      categories: currentFinance.categories.filter((category) => category.id !== categoryId),
    }));
  }

  const value = useMemo(
    () => ({
      hasCompletedOnboarding,
      isReady,
      completeOnboarding,
      login,
      logout,
      profile,
      updateProfile,
      finance,
      updateFinance,
      addExpenseCategory,
      removeExpenseCategory,
      updateExpenseCategory,
      interests,
      skills,
      goals,
      setInterests,
      setSkills,
      setGoals,
      advisorResults,
      setAdvisorResults,
    }),
    [hasCompletedOnboarding, isReady, profile, finance, interests, skills, goals, advisorResults],
  );

  return <UserContext.Provider value={value}>{children}</UserContext.Provider>;
}

export function useUser() {
  const context = useContext(UserContext);
  if (!context) {
    throw new Error('useUser must be used within a UserProvider');
  }
  return context;
}
