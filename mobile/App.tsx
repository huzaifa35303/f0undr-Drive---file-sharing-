import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  Alert,
  FlatList,
  Platform,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";

const DEFAULT_API_BASE =
  Platform.OS === "android" ? "http://10.0.2.2:3030" : "http://localhost:3030";

interface FolderItem {
  id: string;
  name: string;
  updated_at: string;
}

interface FileItem {
  id: string;
  name: string;
  mime_type: string;
  size_bytes: number;
  updated_at: string;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / Math.pow(1024, idx)).toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export default function App() {
  const [apiBase, setApiBase] = useState(DEFAULT_API_BASE);
  const [pendingToken,setPendingToken] = useState("");
  const [gb,setGb] = useState(0);
  const [reason,setReason] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [userName, setUserName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [section, setSection] = useState<"my-drive" | "shared" | "starred">("my-drive");
  const [folderStack, setFolderStack] = useState<Array<{ id: string; name: string }>>([]);
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [loading, setLoading] = useState(false);

  const currentFolderId = folderStack.length > 0 ? folderStack[folderStack.length - 1].id : null;

  const loadItems = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({ section });
      if (currentFolderId) params.set("folderId", currentFolderId);
      const res = await fetch(`${apiBase}/api/items?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok) {
        setFolders(data.folders ?? []);
        setFiles(data.files ?? []);
      }
    } catch {
      Alert.alert("Connection Error", "Could not reach the f0undr Drive server.");
    } finally {
      setLoading(false);
    }
  }, [apiBase, token, section, currentFolderId]);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  const [appeal,setAppeal]=useState("");
  const [step,setStep]=useState<{ticket:string;setup:boolean}|null>(null);
  const [accountKey,setAccountKey]=useState("");
  const [repeat,setRepeat]=useState("");
  const [question,setQuestion]=useState<{id:string;question:string}|null>(null);
  const [answer,setAnswer]=useState("");
  const [emailChallenge,setEmailChallenge]=useState("");
  function resetLogin(){
    setEmailChallenge("");
    setStep(null);setAccountKey("");setRepeat("");setPassword("");setQuestion(null);setAnswer("");
  }
  async function handleLogin() {
    setLoading(true);
    try {
      if(!step&&!question&&!emailChallenge){
        const check=await fetch(apiBase+"/api/auth/challenge?purpose=auth");
        if(!check.ok)throw Error();
        setQuestion(await check.json());return;
      }
      const res = await fetch(`${apiBase}/api/auth`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(step?{action:"key",key:accountKey,confirmKey:repeat,ticket:step.ticket}:{ action: "login", email, password,emailChallenge,code:answer,human:{id:question?.id,answer} }),
      });
      const data = await res.json();
      if(data.emailChallenge){setEmailChallenge(data.emailChallenge);setQuestion(null);setAnswer("");return;}
      if(data.appealTicket){resetLogin();setReason("");setAppeal(data.appealTicket);Alert.alert("Access restricted",data.error);return;}
      if(res.status===202&&data.ticket){setEmailChallenge("");setStep(data);setPassword("");return}
      if (!res.ok) {
        setQuestion(null);setAnswer("");setAccountKey("");setRepeat("");
        if(data.restart)resetLogin();
        Alert.alert("Sign in failed", data.error ?? "Check your credentials.");
        return;
      }
      if(!data.token)throw Error();
      resetLogin();
      if (data.user.storageChosen) setToken(data.token);
      else setPendingToken(data.token);
      setUserName(data.user.name);
    } catch {
      Alert.alert("Network Error", `Unable to reach ${apiBase}`);
    } finally {
      setLoading(false);
    }
  }

  async function handlePickAndUpload() {
    if (!token) return;
    const result = await DocumentPicker.getDocumentAsync({ multiple: true });
    if (result.canceled || !result.assets?.length) return;

    setLoading(true);
    try {
      const formData = new FormData();
      if (currentFolderId) formData.append("folderId", currentFolderId);
      for (const asset of result.assets) {
        formData.append("files", {
          uri: asset.uri,
          name: asset.name,
          type: asset.mimeType ?? "application/octet-stream",
        } as unknown as Blob);
      }
      const res = await fetch(`${apiBase}/api/files/upload`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      if (!res.ok) {
        const err = await res.json();
        Alert.alert("Upload failed", err.error ?? "Try again.");
      } else {
        loadItems();
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleShareLink(type: "file" | "folder", id: string, name: string) {
    if (!token) return;
    const res = await fetch(`${apiBase}/api/shares`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ mode: "link", resourceType: type, resourceId: id, permission: "viewer" }),
    });
    const data = await res.json();
    if (res.ok && data.link?.token) {
      const shareUrl = `${apiBase}/s/${data.link.token}`;
      Alert.alert(`Share link for ${name}`, shareUrl);
    }
  }

  async function handleDownloadAndShare(file: FileItem) {
    if (!token) return;
    const targetUri = `${FileSystem.documentDirectory}${file.name}`;
    const download = await FileSystem.downloadAsync(
      `${apiBase}/api/files/${file.id}/content?download=1`,
      targetUri,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(download.uri);
    } else {
      Alert.alert("Saved", `Downloaded to ${download.uri}`);
    }
  }

  if (appeal) {
    async function submitAppeal(){
      setLoading(true);
      try{
        const response=await fetch(apiBase+"/api/security",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"appeal",ticket:appeal,reason})});
        const data=await response.json();
        Alert.alert("Account review",data.message||data.error);
        if(response.ok||response.status===401){setAppeal("");setReason("");}
      }catch{Alert.alert("Could not send request","Check your connection.");}
      finally{setLoading(false);}
    }
    return <SafeAreaView style={{flex:1}}><ScrollView contentContainerStyle={{padding:24,gap:16}}>
      <Text style={styles.brand}>Request review</Text>
      <Text>Explain why the admin should restore access. Never share your password or key.</Text>
      <TextInput multiline maxLength={1000} value={reason} onChangeText={setReason} placeholder="Reason for review" style={styles.input}/>
      <Pressable disabled={loading||!reason.trim()} onPress={submitAppeal}><Text style={styles.label}>{loading?"Sending…":"Send to admin"}</Text></Pressable>
      <Pressable disabled={loading} onPress={()=>{setAppeal("");setReason("");}}><Text>Back to sign in</Text></Pressable>
    </ScrollView></SafeAreaView>;
  }

  if (pendingToken) {
    async function choose() {
      setLoading(true);
      try {
        const res = await fetch(apiBase+"/api/storage", {method:"POST", headers:{Authorization:"Bearer "+pendingToken,"Content-Type":"application/json"},body:JSON.stringify({gb,reason})});
        const data = await res.json();
        if (!res.ok) return Alert.alert("Storage",data.error);
        if (gb>5) Alert.alert("Request sent","Check Account settings on the Drive website for the admin response.");
        setToken(pendingToken);
        setPendingToken("");
      } catch {Alert.alert("Could not save storage","Try again.");}
      finally {setLoading(false);}
    }
    return <SafeAreaView style={{flex:1}}><ScrollView contentContainerStyle={{padding:24,gap:14}}>
      <Text style={styles.brand}>Choose storage</Text>
      <Text>1 and 5 GB apply immediately. Larger plans require admin approval.</Text>
      {[1,5,25,100,500].map(n=><Pressable key={n} onPress={()=>setGb(n)} style={styles.input}>
        <Text>{n} GB {gb===n?"✓":""}</Text>
      </Pressable>)}
      {gb>5 && <TextInput style={styles.input} value={reason} onChangeText={setReason} maxLength={1000} placeholder="Why do you need this space?"/>}
      <Pressable disabled={loading||!gb||(gb>5&&!reason.trim())} onPress={choose}><Text style={styles.label}>{loading?"Saving…":gb>5?"Send request":"Apply plan"}</Text></Pressable>
      <Pressable disabled={loading} onPress={()=>{setPendingToken("");setReason("");setGb(0);}}><Text>Back to sign in</Text></Pressable>
    </ScrollView></SafeAreaView>;
  }

  if (!token) {
    return (
      <SafeAreaView style={{flex:1}}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.authContainer,{flexGrow:1,flex:undefined}]}>
        <StatusBar style="dark" />
        <Text style={styles.brand}>f0undr Drive</Text>
        <Text style={styles.subtitle}>Mobile workspace &amp; file sharing</Text>

        {!step&&<>
        <Text style={styles.label}>Server URL</Text>
        <TextInput value={apiBase} onChangeText={value=>{resetLogin();setApiBase(value)}} style={styles.input} autoCapitalize="none" />

        <Text style={styles.label}>Email</Text>
        <TextInput value={email} onChangeText={setEmail} style={styles.input} autoCapitalize="none" />

        <Text style={styles.label}>Password</Text>
        <TextInput value={password} onChangeText={setPassword} style={styles.input} secureTextEntry />

        {emailChallenge ? <>
          <Text style={styles.label}>Enter the six-digit code sent to {email}. It expires in 10 minutes.</Text>
          <TextInput value={answer} onChangeText={setAnswer} maxLength={6} keyboardType="number-pad" style={styles.input}/>
          <Pressable onPress={resetLogin}><Text>Back to sign-in</Text></Pressable>
        </> : null}
        {question&&<><Text style={styles.label}>Verify you’re human. What is {question.question}?</Text>
          <TextInput value={answer} onChangeText={setAnswer} keyboardType="number-pad" style={styles.input}/></>}
        </>}
        {step&&<>
          <Text style={styles.label}>{step.setup?"Create a separate account key (12–128 characters). Save it securely.":"Account key"}</Text>
          <TextInput value={accountKey} onChangeText={setAccountKey} secureTextEntry style={styles.input}/>
          {step.setup&&<TextInput placeholder="Confirm account key" value={repeat} onChangeText={setRepeat} secureTextEntry style={styles.input}/>}
          <Pressable onPress={resetLogin}><Text>Back to sign-in</Text></Pressable>
        </>}
        <Pressable style={styles.primaryBtn} onPress={handleLogin} disabled={loading}>
          <Text style={styles.primaryBtnText}>{loading?"Checking…":emailChallenge?"Verify email":step?"Verify key and sign in":"Continue"}</Text>
        </Pressable>
      </ScrollView></SafeAreaView>
    );
  }

  const combined = [
    ...folders.map((f) => ({ kind: "folder" as const, ...f })),
    ...files.map((f) => ({ kind: "file" as const, ...f })),
  ];

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>f0undr Drive</Text>
          <Text style={styles.headerSub}>{userName}</Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable style={styles.uploadBtn} onPress={handlePickAndUpload}>
            <Text style={styles.uploadBtnText}>+ Upload</Text>
          </Pressable>
          <Pressable style={styles.ghostBtn} onPress={() => setToken(null)}>
            <Text style={styles.ghostBtnText}>Sign out</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.tabs}>
        {(["my-drive", "shared", "starred"] as const).map((tab) => (
          <Pressable
            key={tab}
            onPress={() => {
              setSection(tab);
              setFolderStack([]);
            }}
            style={[styles.tab, section === tab && styles.tabActive]}
          >
            <Text style={[styles.tabText, section === tab && styles.tabTextActive]}>
              {tab === "my-drive" ? "My Drive" : tab === "shared" ? "Shared" : "Starred"}
            </Text>
          </Pressable>
        ))}
      </View>

      {folderStack.length > 0 && (
        <Pressable
          style={styles.backRow}
          onPress={() => setFolderStack((prev) => prev.slice(0, -1))}
        >
          <Text style={styles.backText}>Back to parent ({folderStack[folderStack.length - 1].name})</Text>
        </Pressable>
      )}

      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color="#252527" />
      ) : (
        <FlatList
          data={combined}
          keyExtractor={(item) => `${item.kind}-${item.id}`}
          contentContainerStyle={{ padding: 16, gap: 10 }}
          ListEmptyComponent={<Text style={styles.emptyText}>No files or folders here yet.</Text>}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <Pressable
                style={{ flex: 1 }}
                onPress={() => {
                  if (item.kind === "folder") {
                    setFolderStack((prev) => [...prev, { id: item.id, name: item.name }]);
                  } else {
                    handleDownloadAndShare(item);
                  }
                }}
              >
                <Text style={styles.itemName}>
                  {item.kind === "folder" ? "[Folder] " : ""}
                  {item.name}
                </Text>
                <Text style={styles.itemMeta}>
                  {item.kind === "folder" ? "Tap to open" : formatBytes(item.size_bytes)}
                </Text>
              </Pressable>
              <Pressable
                style={styles.shareChip}
                onPress={() => handleShareLink(item.kind, item.id, item.name)}
              >
                <Text style={styles.shareChipText}>Share</Text>
              </Pressable>
            </View>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  authContainer: { flex: 1, backgroundColor: "#f7f7f6", padding: 24, justifyContent: "center" },
  brand: { fontSize: 28, fontWeight: "700", color: "#1b1b1c" },
  subtitle: { fontSize: 14, color: "#606064", marginBottom: 24, marginTop: 4 },
  label: { fontSize: 13, fontWeight: "600", color: "#1b1b1c", marginBottom: 6, marginTop: 12 },
  input: {
    backgroundColor: "#ffffff",
    borderColor: "#dfdfdc",
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  primaryBtn: {
    backgroundColor: "#252527",
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: "center",
    marginTop: 20,
  },
  primaryBtnText: { color: "#ffffff", fontWeight: "600", fontSize: 15 },
  container: { flex: 1, backgroundColor: "#f7f7f6" },
  header: {
    backgroundColor: "#ffffff",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#dfdfdc",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  headerTitle: { fontSize: 17, fontWeight: "700", color: "#1b1b1c" },
  headerSub: { fontSize: 12, color: "#606064" },
  headerActions: { flexDirection: "row", gap: 8 },
  uploadBtn: { backgroundColor: "#252527", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  uploadBtnText: { color: "#ffffff", fontSize: 13, fontWeight: "600" },
  ghostBtn: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: "#dfdfdc" },
  ghostBtnText: { color: "#1b1b1c", fontSize: 13 },
  tabs: { flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingTop: 12 },
  tab: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, backgroundColor: "#f1f1ef" },
  tabActive: { backgroundColor: "#eaeae7" },
  tabText: { fontSize: 13, color: "#606064", fontWeight: "500" },
  tabTextActive: { color: "#252527", fontWeight: "600" },
  backRow: { paddingHorizontal: 16, paddingTop: 12 },
  backText: { color: "#252527", fontSize: 13, fontWeight: "600" },
  emptyText: { textAlign: "center", color: "#606064", marginTop: 40 },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#dfdfdc",
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  itemName: { fontSize: 14, fontWeight: "600", color: "#1b1b1c" },
  itemMeta: { fontSize: 12, color: "#606064", marginTop: 2 },
  shareChip: { backgroundColor: "#f1f1ef", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  shareChipText: { fontSize: 12, fontWeight: "600", color: "#1b1b1c" },
});
