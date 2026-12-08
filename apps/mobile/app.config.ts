import type { ExpoConfig } from "expo/config";

// Public (EXPO_PUBLIC_*) values only. Secrets (service role, Gemini key) live in Supabase, never here.
const config: ExpoConfig = {
  name: "MediBox",
  slug: "medibox",
  scheme: "medibox",
  version: "0.1.0",
  orientation: "portrait",
  icon: "./assets/icon.png",
  userInterfaceStyle: "light",
  backgroundColor: "#F6F8FB",
  ios: {
    supportsTablet: false,
    bundleIdentifier: "com.medibox.app",
    infoPlist: {
      NSCameraUsageDescription: "MediBox uses the camera to scan prescriptions and reports. / প্রেসক্রিপশন ও রিপোর্ট স্ক্যান করতে ক্যামেরা ব্যবহার করা হয়।",
      NSPhotoLibraryUsageDescription: "MediBox lets you upload prescriptions and reports from your photos.",
      NSLocationWhenInUseUsageDescription: "MediBox uses your location to find nearby hospitals, pharmacies and blood donors.",
    },
  },
  android: {
    package: "com.medibox.app",
    adaptiveIcon: {
      backgroundColor: "#0F3D8C",
      foregroundImage: "./assets/android-icon-foreground.png",
      backgroundImage: "./assets/android-icon-background.png",
      monochromeImage: "./assets/android-icon-monochrome.png",
    },
    permissions: ["CAMERA", "ACCESS_COARSE_LOCATION", "POST_NOTIFICATIONS", "SCHEDULE_EXACT_ALARM"],
    blockedPermissions: ["android.permission.RECORD_AUDIO", "android.permission.ACCESS_BACKGROUND_LOCATION"],
    predictiveBackGestureEnabled: false,
  },
  web: { favicon: "./assets/favicon.png", bundler: "metro" },
  plugins: [
    "expo-router",
    "expo-secure-store",
    "expo-sharing",
    "expo-localization",
    "expo-web-browser",
    "expo-font",
    "@react-native-community/datetimepicker",
    ["expo-splash-screen", { image: "./assets/splash-icon.png", imageWidth: 160, backgroundColor: "#0F3D8C" }],
    ["expo-notifications", { color: "#0F3D8C", defaultChannel: "reminders" }],
    ["expo-image-picker", { cameraPermission: "MediBox uses the camera to scan prescriptions and reports.", microphonePermission: false }],
    ["expo-location", { locationWhenInUsePermission: "MediBox uses your location to find nearby hospitals, pharmacies and blood donors." }],
  ],
  experiments: { typedRoutes: true },
  extra: {
    // Public web origin used for Emergency ID QR codes (the admin app serves /e/[token]).
    publicWebUrl: process.env.EXPO_PUBLIC_WEB_URL ?? "https://medibox.example.com",
    eas: { projectId: process.env.EAS_PROJECT_ID },
  },
};

export default config;
