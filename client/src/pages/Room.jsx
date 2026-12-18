import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { io } from "socket.io-client";
import Brand from "../components/Brand";

function Room() {
  const { roomCode } = useParams();
  const navigate = useNavigate();

  const [socket, setSocket] = useState(null);
  const [participants, setParticipants] = useState([]);
  const [remotePeers, setRemotePeers] = useState([]);
  const [peerStats, setPeerStats] = useState({});
  const [messages, setMessages] = useState([]);
  const [message, setMessage] = useState("");
  const [cameraOn, setCameraOn] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [localStream, setLocalStream] = useState(null);
  const [callError, setCallError] = useState("");
  const [screenSharing, setScreenSharing] = useState(false);

  const localVideoRef = useRef(null);
  const socketRef = useRef(null);
  const peerConnectionsRef = useRef(new Map());
  const previousVideoStatsRef = useRef(new Map());
  const adaptiveModesRef = useRef(new Map());
  const adaptiveSenderModesRef = useRef(new WeakMap());
  const statsPollingRef = useRef(false);
  const localStreamRef = useRef(null);
  const screenStreamRef = useRef(null);
  const remoteTrackListenersRef = useRef(new Map());
  const pendingIceCandidatesRef = useRef(new Map());
  const handlingOffersRef = useRef(new Set());
  const startingCallsRef = useRef(new Set());
  const participantsRef = useRef([]);
  const mediaLifecycleRef = useRef(0);
  const roomCodeRef = useRef(roomCode);

  const user = JSON.parse(localStorage.getItem("user"));
  const userName = user?.name;
  const closePeerConnection = useCallback((socketId, updateUi = true) => {
    const peerConnection = peerConnectionsRef.current.get(socketId);
    peerConnectionsRef.current.delete(socketId);
    pendingIceCandidatesRef.current.delete(socketId);
    previousVideoStatsRef.current.delete(socketId);
    adaptiveModesRef.current.delete(socketId);
    handlingOffersRef.current.delete(socketId);
    startingCallsRef.current.delete(socketId);

    if (peerConnection) {
      const trackListeners = remoteTrackListenersRef.current.get(socketId);
      for (const [track, listeners] of trackListeners || []) {
        track.removeEventListener("mute", listeners.onMute);
        track.removeEventListener("unmute", listeners.onUnmute);
        track.removeEventListener("ended", listeners.onEnded);
      }
      remoteTrackListenersRef.current.delete(socketId);
      peerConnection.onicecandidate = null;
      peerConnection.ontrack = null;
      peerConnection.onconnectionstatechange = null;
      peerConnection.oniceconnectionstatechange = null;

      if (peerConnection.signalingState !== "closed") {
        peerConnection.close();
      }
    }

    if (updateUi) {
      setRemotePeers((currentPeers) =>
        currentPeers.filter((peer) => peer.socketId !== socketId)
      );
      setPeerStats((currentStats) => {
        const nextStats = { ...currentStats };
        delete nextStats[socketId];
        return nextStats;
      });
    }
  }, []);

  const closeAllPeerConnections = useCallback((updateUi = true) => {
    for (const socketId of peerConnectionsRef.current.keys()) {
      closePeerConnection(socketId, updateUi);
    }
    if (updateUi) {
      setRemotePeers([]);
    }
    setPeerStats({});
  }, [closePeerConnection]);

  const updateRemotePeer = useCallback((socketId, update) => {
    setRemotePeers((currentPeers) => {
      const existingPeer = currentPeers.find((peer) => peer.socketId === socketId);
      const participant = participantsRef.current.find(
        (item) => item.socketId === socketId
      );
      const peer = {
        socketId,
        userName: participant?.userName || existingPeer?.userName || "Participant",
        stream: null,
        cameraOn: false,
        micOn: false,
        ...existingPeer,
        ...update,
      };
      return existingPeer
        ? currentPeers.map((item) => item.socketId === socketId ? peer : item)
        : [...currentPeers, peer];
    });
  }, []);

  const emitMediaState = useCallback((stream = localStreamRef.current) => {
    const activeSocket = socketRef.current;
    if (!activeSocket?.connected) {
      return;
    }

    const videoTrack = stream?.getVideoTracks().find((track) => track.readyState === "live");
    const audioTrack = stream?.getAudioTracks().find((track) => track.readyState === "live");
    activeSocket.emit("media-state", {
      roomCode: roomCodeRef.current,
      cameraOn: Boolean(videoTrack),
      micOn: Boolean(audioTrack?.enabled),
    });
  }, []);

  const stopLocalMedia = useCallback(() => {
    mediaLifecycleRef.current += 1;
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    localStreamRef.current = null;
    setLocalStream(null);
    setCameraOn(false);
    setMicOn(false);
  }, []);

  const ensureLocalMedia = useCallback(async () => {
    const existingStream = localStreamRef.current;
    const lifecycle = mediaLifecycleRef.current;
    const hasVideo = existingStream?.getVideoTracks().some((track) => track.readyState === "live");
    const hasAudio = existingStream?.getAudioTracks().some((track) => track.readyState === "live");

    if (hasVideo && hasAudio) {
      return existingStream;
    }
    if (existingStream?.getTracks().some((track) => track.readyState === "live")) {
      return existingStream;
    }

    try {
      const acquiredStream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true,
      });
      if (mediaLifecycleRef.current !== lifecycle) {
        acquiredStream.getTracks().forEach((track) => track.stop());
        return null;
      }
      const stream = localStreamRef.current || new MediaStream();

      for (const kind of ["video", "audio"]) {
        const acquiredTrack = acquiredStream.getTracks().find((track) => track.kind === kind);
        const hasLiveTrack = stream.getTracks().some(
          (track) => track.kind === kind && track.readyState === "live"
        );

        if (acquiredTrack && !hasLiveTrack) {
          stream.addTrack(acquiredTrack);
        } else if (acquiredTrack) {
          acquiredTrack.stop();
        }
      }

      localStreamRef.current = stream;
      setLocalStream(stream);
      setCameraOn(stream.getVideoTracks().some((track) => track.readyState === "live"));
      setMicOn(stream.getAudioTracks().some((track) => track.readyState === "live" && track.enabled));
      return stream;
    } catch (error) {
      console.error("Unable to access camera and microphone:", error);
      setCallError(`Camera/microphone access failed: ${error.message}`);
      return existingStream || null;
    }
  }, []);

  const findSenderForKind = (peerConnection, kind) => {
    const transceiver = peerConnection.getTransceivers().find(
      (item) => item.receiver.track.kind === kind
    );
    return transceiver?.sender ||
      peerConnection.getSenders().find((sender) => sender.track?.kind === kind);
  };

  const replaceSenderTrack = useCallback(async (kind, track, stream) => {
    await Promise.all(
      Array.from(peerConnectionsRef.current.values()).map(async (peerConnection) => {
        if (peerConnection.signalingState === "closed") {
          return;
        }
        const sender = findSenderForKind(peerConnection, kind);
        if (sender) {
          await sender.replaceTrack(track);
        } else if (track && stream) {
          peerConnection.addTrack(track, stream);
        }
      })
    );
  }, []);

  const addLocalTracks = useCallback(async (peerConnection, stream) => {
    if (!stream) {
      return;
    }

    for (const track of stream.getTracks()) {
      if (track.readyState !== "live") {
        continue;
      }

      const sender = findSenderForKind(peerConnection, track.kind);
      if (sender) {
        if (sender.track !== track) {
          await sender.replaceTrack(track);
        }
      } else {
        peerConnection.addTrack(track, stream);
      }
    }
  }, []);

  const setupPeerConnection = useCallback((socketInstance, peerSocketId) => {
    const existingConnection = peerConnectionsRef.current.get(peerSocketId);
    if (existingConnection && existingConnection.signalingState !== "closed") {
      return existingConnection;
    }

    const iceServers = [{ urls: "stun:stun.l.google.com:19302" }];
    const turnUrl = import.meta.env.VITE_TURN_URL;
    if (turnUrl) {
      const turnServer = { urls: turnUrl };
      if (import.meta.env.VITE_TURN_USERNAME) {
        turnServer.username = import.meta.env.VITE_TURN_USERNAME;
      }
      if (import.meta.env.VITE_TURN_CREDENTIAL) {
        turnServer.credential = import.meta.env.VITE_TURN_CREDENTIAL;
      }
      iceServers.push(turnServer);
    }

    const peerConnection = new RTCPeerConnection({ iceServers });
    peerConnectionsRef.current.set(peerSocketId, peerConnection);

    peerConnection.onicecandidate = (event) => {
      if (event.candidate) {
        socketInstance.emit("webrtc-ice-candidate", {
          roomCode: roomCodeRef.current,
          candidate: event.candidate,
          targetSocketId: peerSocketId,
        });
      }
    };

    peerConnection.ontrack = (event) => {
      let stream = event.streams[0];
      if (!stream) {
        stream = new MediaStream();
        if (!stream.getTracks().includes(event.track)) {
          stream.addTrack(event.track);
        }
      }

      if (stream === localStreamRef.current) {
        console.error("Rejected local MediaStream received as a remote stream.");
        setCallError("WebRTC returned the local stream as remote media.");
        return;
      }

      updateRemotePeer(peerSocketId, { stream });

      if (event.track.kind === "video") {
        const videoTrack = event.track;
        const listeners = {
          onMute: () => updateRemotePeer(peerSocketId, { cameraOn: false }),
          onUnmute: () => updateRemotePeer(peerSocketId, { cameraOn: true }),
          onEnded: () => updateRemotePeer(peerSocketId, { cameraOn: false }),
        };
        videoTrack.addEventListener("mute", listeners.onMute);
        videoTrack.addEventListener("unmute", listeners.onUnmute);
        videoTrack.addEventListener("ended", listeners.onEnded);
        if (!remoteTrackListenersRef.current.has(peerSocketId)) {
          remoteTrackListenersRef.current.set(peerSocketId, new Map());
        }
        remoteTrackListenersRef.current.get(peerSocketId).set(videoTrack, listeners);
        updateRemotePeer(peerSocketId, {
          cameraOn: videoTrack.readyState === "live" && !videoTrack.muted,
        });
      }
    };

    const handleConnectionFailure = () => {
      if (peerConnectionsRef.current.get(peerSocketId) !== peerConnection) {
        return;
      }
      closePeerConnection(peerSocketId);
      setCallError("A peer connection failed. Other participants remain connected.");
    };

    peerConnection.onconnectionstatechange = () => {
      if (peerConnection.connectionState === "connected") {
        setCallError("");
      } else if (peerConnection.connectionState === "failed") {
        handleConnectionFailure();
      }
    };

    peerConnection.oniceconnectionstatechange = () => {
      if (peerConnection.iceConnectionState === "failed") {
        handleConnectionFailure();
      }
    };

    return peerConnection;
  }, [closePeerConnection, updateRemotePeer]);

  const flushIceCandidates = useCallback(async (peerSocketId, peerConnection) => {
    const pendingCandidates = pendingIceCandidatesRef.current.get(peerSocketId) || [];
    while (
      pendingCandidates.length > 0 &&
      peerConnection.remoteDescription &&
      peerConnectionsRef.current.get(peerSocketId) === peerConnection
    ) {
      const candidate = pendingCandidates.shift();
      try {
        await peerConnection.addIceCandidate(candidate);
      } catch (error) {
        console.error("Unable to add queued ICE candidate:", error);
        setCallError(`ICE candidate could not be added: ${error.message}`);
      }
    }
    pendingIceCandidatesRef.current.set(peerSocketId, pendingCandidates);
  }, []);

  const handleIceCandidate = useCallback(async ({ candidate, fromSocketId }) => {
    if (!candidate || !fromSocketId) {
      return;
    }

    const peerConnection = peerConnectionsRef.current.get(fromSocketId);
    if (!peerConnection || !peerConnection.remoteDescription) {
      if (!pendingIceCandidatesRef.current.has(fromSocketId)) {
        pendingIceCandidatesRef.current.set(fromSocketId, []);
      }
      pendingIceCandidatesRef.current.get(fromSocketId).push(candidate);
      return;
    }

    try {
      await peerConnection.addIceCandidate(candidate);
    } catch (error) {
      console.error("Unable to add ICE candidate:", error);
      setCallError(`ICE candidate could not be added: ${error.message}`);
    }
  }, []);

  const handleOffer = useCallback(async (payload, socketInstance) => {
    const peerSocketId = payload?.fromSocketId;
    if (!payload?.offer || !peerSocketId || handlingOffersRef.current.has(peerSocketId)) {
      return;
    }

    handlingOffersRef.current.add(peerSocketId);
    try {
      const peerConnection = setupPeerConnection(socketInstance, peerSocketId);

      if (peerConnection.remoteDescription?.sdp === payload.offer.sdp) {
        return;
      }
      if (peerConnection.signalingState !== "stable") {
        throw new Error(`Cannot apply offer while signaling state is ${peerConnection.signalingState}.`);
      }

      const stream = await ensureLocalMedia();
      if (peerConnectionsRef.current.get(peerSocketId) !== peerConnection) {
        return;
      }
      if (stream) {
        await addLocalTracks(peerConnection, stream);
      }

      await peerConnection.setRemoteDescription(payload.offer);
      if (peerConnectionsRef.current.get(peerSocketId) !== peerConnection) {
        return;
      }
      await flushIceCandidates(peerSocketId, peerConnection);
      if (peerConnectionsRef.current.get(peerSocketId) !== peerConnection) {
        return;
      }

      const answer = await peerConnection.createAnswer();
      await peerConnection.setLocalDescription(answer);
      if (peerConnectionsRef.current.get(peerSocketId) !== peerConnection) {
        return;
      }
      emitMediaState(stream);
      socketInstance.emit("webrtc-answer", {
        roomCode: roomCodeRef.current,
        answer: peerConnection.localDescription,
        targetSocketId: peerSocketId,
      });
      setCallError("");
    } catch (error) {
      console.error("WebRTC offer negotiation failed:", error);
      closePeerConnection(peerSocketId);
      setCallError(`Could not negotiate the incoming call: ${error.message}`);
    } finally {
      handlingOffersRef.current.delete(peerSocketId);
    }
  }, [addLocalTracks, closePeerConnection, emitMediaState, ensureLocalMedia, flushIceCandidates, setupPeerConnection]);

  const handleAnswer = useCallback(async ({ answer, fromSocketId }) => {
    const peerConnection = peerConnectionsRef.current.get(fromSocketId);
    if (!answer || !peerConnection) {
      return;
    }
    if (peerConnection.signalingState !== "have-local-offer") {
      if (peerConnection.remoteDescription?.sdp === answer.sdp) {
        return;
      }
      setCallError(`Unexpected WebRTC answer while signaling state is ${peerConnection.signalingState}.`);
      return;
    }

    try {
      await peerConnection.setRemoteDescription(answer);
      await flushIceCandidates(fromSocketId, peerConnection);
      if (peerConnectionsRef.current.get(fromSocketId) === peerConnection) {
        setCallError("");
      }
    } catch (error) {
      console.error("WebRTC answer negotiation failed:", error);
      if (peerConnectionsRef.current.get(fromSocketId) === peerConnection) {
        closePeerConnection(fromSocketId);
        setCallError(`Could not apply the call answer: ${error.message}`);
      }
    }
  }, [closePeerConnection, flushIceCandidates]);

  const startCall = useCallback(async (socketInstance, peerSocketId) => {
    if (!peerSocketId || startingCallsRef.current.has(peerSocketId)) {
      return;
    }

    const existingConnection = peerConnectionsRef.current.get(peerSocketId);
    if (existingConnection && existingConnection.signalingState !== "closed") {
      return;
    }

    startingCallsRef.current.add(peerSocketId);
    try {
      const stream = await ensureLocalMedia();
      if (!socketInstance.connected || !startingCallsRef.current.has(peerSocketId)) {
        return;
      }
      if (!stream || stream.getTracks().every((track) => track.readyState !== "live")) {
        setCallError("Turn on your camera or microphone before starting the call.");
        return;
      }

      const peerConnection = setupPeerConnection(socketInstance, peerSocketId);
      if (peerConnection.signalingState !== "stable") {
        throw new Error(`Cannot create an offer while signaling state is ${peerConnection.signalingState}.`);
      }

      await addLocalTracks(peerConnection, stream);
      const offer = await peerConnection.createOffer();
      if (
        peerConnectionsRef.current.get(peerSocketId) !== peerConnection ||
        !socketInstance.connected
      ) {
        return;
      }
      await peerConnection.setLocalDescription(offer);
      if (
        peerConnectionsRef.current.get(peerSocketId) !== peerConnection ||
        !socketInstance.connected
      ) {
        return;
      }
      socketInstance.emit("webrtc-offer", {
        roomCode: roomCodeRef.current,
        offer: peerConnection.localDescription,
        targetSocketId: peerSocketId,
      });
      emitMediaState(stream);
      setCallError("");
    } catch (error) {
      console.error("WebRTC offer creation failed:", error);
      closePeerConnection(peerSocketId);
      setCallError(`Could not start the call: ${error.message}`);
    } finally {
      startingCallsRef.current.delete(peerSocketId);
    }
  }, [addLocalTracks, closePeerConnection, emitMediaState, ensureLocalMedia, setupPeerConnection]);

  const startCallsForParticipants = useCallback((socketInstance) => {
    if (!socketInstance?.connected) {
      return;
    }
    for (const participant of participantsRef.current) {
      if (
        participant.socketId !== socketInstance.id &&
        !peerConnectionsRef.current.has(participant.socketId)
      ) {
        void startCall(socketInstance, participant.socketId);
      }
    }
  }, [startCall]);

  const stopScreenShare = useCallback(async () => {
    const screenStream = screenStreamRef.current;
    if (!screenStream) {
      return;
    }

    screenStream.getTracks().forEach((track) => {
      track.onended = null;
      track.stop();
    });
    screenStreamRef.current = null;
    setScreenSharing(false);

    const cameraTrack = localStreamRef.current
      ?.getVideoTracks()
      .find((track) => track.readyState === "live");

    try {
      await replaceSenderTrack("video", cameraTrack || null, localStreamRef.current);
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = cameraTrack ? localStreamRef.current : null;
      }
      emitMediaState(localStreamRef.current);
    } catch (error) {
      console.error("Error restoring camera after screen share:", error);
    }
  }, [emitMediaState, replaceSenderTrack]);

  useEffect(() => {
    roomCodeRef.current = roomCode;
    const roomSocket = io(
      import.meta.env.VITE_API_URL || "http://localhost:5000",
      { auth: { token: localStorage.getItem("token") } }
    );
    socketRef.current = roomSocket;

    roomSocket.on("connect", () => {
      setSocket(roomSocket);
      roomSocket.emit("join-room", { roomCode });
    });
    roomSocket.on("connect_error", (error) => {
      setSocket(null);
      setCallError(
        error.message === "Authentication error"
          ? "Your session is invalid or expired. Please sign in again."
          : "Unable to connect to the room server."
      );
    });
    roomSocket.on("disconnect", () => {
      setSocket(null);
      closeAllPeerConnections();
      participantsRef.current = [];
      setParticipants([]);
      stopLocalMedia();
    });
    roomSocket.on("participants-updated", ({ participants: updatedParticipants }) => {
      const currentParticipants = Array.isArray(updatedParticipants) ? updatedParticipants : [];
      participantsRef.current = currentParticipants;
      setParticipants(currentParticipants);
      setRemotePeers((currentPeers) =>
        currentParticipants
          .filter((participant) => participant.socketId !== roomSocket.id)
          .map((participant) => ({
            socketId: participant.socketId,
            userName: participant.userName,
            stream: currentPeers.find((peer) => peer.socketId === participant.socketId)?.stream || null,
            cameraOn: currentPeers.find((peer) => peer.socketId === participant.socketId)?.cameraOn || false,
            micOn: currentPeers.find((peer) => peer.socketId === participant.socketId)?.micOn || false,
          }))
      );
    });
    roomSocket.on("chat-history", (history) => {
      setMessages(history);
    });
    roomSocket.on("receive-message", (newMessage) => {
      setMessages((previousMessages) => [...previousMessages, newMessage]);
    });
    roomSocket.on("user-joined", ({ socketId: joinedSocketId, userName: joinedUser, shouldInitiate }) => {
      console.log(`${joinedUser} joined the room`);
      if (shouldInitiate && joinedSocketId) {
        void startCall(roomSocket, joinedSocketId);
      }
    });
    roomSocket.on("user-left", ({ socketId: departedSocketId, userName: departedUser }) => {
      if (departedSocketId) {
        closePeerConnection(departedSocketId);
      }
      setCallError(`${departedUser || "A participant"} left the call.`);
    });
    roomSocket.on("media-state", ({ socketId: senderSocketId, cameraOn: cameraEnabled, micOn: micEnabled }) => {
      if (!senderSocketId || senderSocketId === roomSocket.id) {
        return;
      }
      updateRemotePeer(senderSocketId, {
        cameraOn: Boolean(cameraEnabled),
        micOn: Boolean(micEnabled),
      });
    });
    roomSocket.on("webrtc-offer", (payload) => {
      void handleOffer(payload, roomSocket);
    });
    roomSocket.on("webrtc-answer", (payload) => {
      void handleAnswer(payload);
    });
    roomSocket.on("webrtc-ice-candidate", (payload) => {
      void handleIceCandidate(payload);
    });

    return () => {
      roomSocket.emit("leave-room");
      roomSocket.disconnect();
      if (socketRef.current === roomSocket) {
        socketRef.current = null;
      }
      void stopScreenShare();
      closeAllPeerConnections(false);
      setRemotePeers([]);
      participantsRef.current = [];
      mediaLifecycleRef.current += 1;
      localStreamRef.current?.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    };
  }, [
    closeAllPeerConnections,
    closePeerConnection,
    handleAnswer,
    handleIceCandidate,
    handleOffer,
    roomCode,
    stopLocalMedia,
    startCall,
    stopScreenShare,
    updateRemotePeer,
    userName,
  ]);

  useEffect(() => {
    let active = true;

    const applyVideoBitrate = async (socketId, peerConnection, mode) => {
      const videoSenders = new Set(
        peerConnection
          .getTransceivers()
          .filter((transceiver) => transceiver.receiver.track.kind === "video")
          .map((transceiver) => transceiver.sender)
      );
      peerConnection.getSenders().forEach((sender) => {
        if (sender.track?.kind === "video") {
          videoSenders.add(sender);
        }
      });

      for (const sender of videoSenders) {
        if (adaptiveSenderModesRef.current.get(sender) === mode) {
          continue;
        }

        try {
          const parameters = sender.getParameters();
          if (!parameters.encodings?.length) {
            console.error(`Video sender for peer ${socketId} has no encodings to configure.`);
            continue;
          }

          parameters.encodings = parameters.encodings.map((encoding) => ({
            ...encoding,
            maxBitrate: mode === "capped" ? 250000 : 1500000,
            scaleResolutionDownBy: mode === "capped" ? 2 : 1,
          }));
          await sender.setParameters(parameters);
          adaptiveSenderModesRef.current.set(sender, mode);
        } catch (error) {
          console.error(`Unable to update video bitrate for peer ${socketId}:`, error);
        }
      }
    };

    const pollPeerStats = async () => {
      if (statsPollingRef.current) {
        return;
      }
      statsPollingRef.current = true;
      const currentMetrics = {};

      try {
        for (const [socketId, peerConnection] of peerConnectionsRef.current) {
          if (peerConnection.signalingState === "closed") {
            continue;
          }

          try {
            const stats = await peerConnection.getStats();
            if (
              !active ||
              peerConnectionsRef.current.get(socketId) !== peerConnection
            ) {
              continue;
            }

            const candidatePairs = [];
            let packetsLost = 0;
            let packetsReceived = 0;
            let jitterTotal = 0;
            let jitterReportCount = 0;

            stats.forEach((report) => {
              if (report.type === "candidate-pair" && report.state === "succeeded") {
                candidatePairs.push(report);
              } else if (report.type === "inbound-rtp" && report.kind === "video") {
                packetsLost += Math.max(0, report.packetsLost || 0);
                packetsReceived += Math.max(0, report.packetsReceived || 0);
                if (typeof report.jitter === "number") {
                  jitterTotal += report.jitter;
                  jitterReportCount += 1;
                }
              }
            });

            const candidatePair =
              candidatePairs.find((report) => report.selected) ||
              candidatePairs.find((report) => report.nominated) ||
              candidatePairs[0];
            const rttMs =
              typeof candidatePair?.roundTripTime === "number"
                ? candidatePair.roundTripTime * 1000
                : null;

            const previousCounters = previousVideoStatsRef.current.get(socketId);
            const lostDelta = previousCounters
              ? Math.max(0, packetsLost - previousCounters.packetsLost)
              : packetsLost;
            const receivedDelta = previousCounters
              ? Math.max(0, packetsReceived - previousCounters.packetsReceived)
              : packetsReceived;
            previousVideoStatsRef.current.set(socketId, { packetsLost, packetsReceived });

            const packetTotal = lostDelta + receivedDelta;
            const packetLossPct = packetTotal
              ? (lostDelta / packetTotal) * 100
              : 0;
            const jitterMs = jitterReportCount
              ? (jitterTotal / jitterReportCount) * 1000
              : null;
            const quality =
              rttMs !== null && rttMs < 100 && packetLossPct < 2
                ? "good"
                : rttMs !== null && rttMs < 250 && packetLossPct < 5
                  ? "fair"
                  : "poor";

            currentMetrics[socketId] = {
              rttMs,
              packetLossPct,
              jitterMs,
              quality,
            };

            const currentMode = adaptiveModesRef.current.get(socketId) || "normal";
            const desiredMode =
              packetLossPct > 5 || (rttMs !== null && rttMs > 300)
                ? "capped"
                : quality === "good"
                  ? "normal"
                  : currentMode;
            adaptiveModesRef.current.set(socketId, desiredMode);
            await applyVideoBitrate(socketId, peerConnection, desiredMode);
          } catch (error) {
            console.error(`Unable to collect network stats for peer ${socketId}:`, error);
          }
        }

        if (active) {
          setPeerStats((previousStats) => {
            const nextStats = {};
            for (const [socketId, metrics] of Object.entries(previousStats)) {
              if (peerConnectionsRef.current.has(socketId)) {
                nextStats[socketId] = metrics;
              }
            }
            for (const [socketId, metrics] of Object.entries(currentMetrics)) {
              if (peerConnectionsRef.current.has(socketId)) {
                nextStats[socketId] = metrics;
              }
            }
            return nextStats;
          });
        }
      } finally {
        statsPollingRef.current = false;
      }
    };

    const intervalId = window.setInterval(() => {
      void pollPeerStats();
    }, 2000);

    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, []);

  useEffect(() => {
    localStreamRef.current = localStream;
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
      if (localVideoRef.current.srcObject !== localStream) {
        setCallError("Could not attach the local MediaStream to the video element.");
      }
    }
  }, [localStream, cameraOn]);

  const sendMessage = (event) => {
    event.preventDefault();
    if (!message.trim() || !socket) {
      return;
    }
    socket.emit("send-message", { roomCode, userName, message });
    setMessage("");
  };

  const leaveRoom = () => {
    const roomSocket = socketRef.current;
    if (roomSocket) {
      roomSocket.emit("leave-room");
      roomSocket.disconnect();
      socketRef.current = null;
    }
    setSocket(null);
    void stopScreenShare();
    closeAllPeerConnections();
    stopLocalMedia();
    navigate("/dashboard");
  };

  const toggleMic = async () => {
    const stream = localStreamRef.current;
    const audioTrack = stream?.getAudioTracks().find((track) => track.readyState === "live");

    if (audioTrack) {
      audioTrack.enabled = !audioTrack.enabled;
      setMicOn(audioTrack.enabled);
      emitMediaState(stream);
      return;
    }

    let newTrack;
    let currentStream;
    const lifecycle = mediaLifecycleRef.current;
    try {
      const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (mediaLifecycleRef.current !== lifecycle) {
        audioStream.getTracks().forEach((track) => track.stop());
        return;
      }
      newTrack = audioStream.getAudioTracks()[0];
      currentStream = localStreamRef.current || new MediaStream();
      currentStream.addTrack(newTrack);
      localStreamRef.current = currentStream;
      setLocalStream(currentStream);
      await replaceSenderTrack("audio", newTrack, currentStream);
      setMicOn(true);
      emitMediaState(currentStream);
      setCallError("");
      startCallsForParticipants(socketRef.current);
    } catch (error) {
      newTrack?.stop();
      if (newTrack && currentStream?.getTracks().includes(newTrack)) {
        currentStream.removeTrack(newTrack);
      }
      console.error("Microphone access or sender update failed:", error);
      setCallError(`Microphone could not be enabled: ${error.message}`);
    }
  };

  const toggleCamera = async () => {
    const stream = localStreamRef.current;
    const videoTrack = stream?.getVideoTracks().find((track) => track.readyState === "live");

    if (videoTrack) {
      try {
        await replaceSenderTrack("video", null, stream);
        videoTrack.stop();
        stream.removeTrack(videoTrack);
        setLocalStream(stream);
        setCameraOn(false);
        emitMediaState(stream);
        setCallError("");
      } catch (error) {
        console.error("Unable to stop camera track on the peer connection:", error);
        setCallError(`Camera could not be turned off: ${error.message}`);
      }
      return;
    }

    let newTrack;
    let currentStream;
    const lifecycle = mediaLifecycleRef.current;
    try {
      const videoStream = await navigator.mediaDevices.getUserMedia({ video: true });
      if (mediaLifecycleRef.current !== lifecycle) {
        videoStream.getTracks().forEach((track) => track.stop());
        return;
      }
      newTrack = videoStream.getVideoTracks()[0];
      currentStream = localStreamRef.current || new MediaStream();
      currentStream.addTrack(newTrack);
      localStreamRef.current = currentStream;
      setLocalStream(currentStream);
      await replaceSenderTrack("video", newTrack, currentStream);
      setCameraOn(true);
      emitMediaState(currentStream);
      setCallError("");
      startCallsForParticipants(socketRef.current);
    } catch (error) {
      newTrack?.stop();
      if (newTrack && currentStream?.getTracks().includes(newTrack)) {
        currentStream.removeTrack(newTrack);
      }
      console.error("Camera access or sender update failed:", error);
      setCallError(`Camera could not be enabled: ${error.message}`);
    }
  };

const toggleScreenShare = async () => {
  if (screenSharing) {
    await stopScreenShare();
    return;
  }

  try {
    const displayStream = await navigator.mediaDevices.getDisplayMedia({
      video: { cursor: "always" },
      audio: false,
    });
    const screenTrack = displayStream.getVideoTracks()[0];
    if (!screenTrack) return;

    screenStreamRef.current = displayStream;
    setScreenSharing(true);

    // Handle user clicking the browser's built-in "Stop sharing" button
    screenTrack.onended = () => {
      void stopScreenShare();
    };

    await replaceSenderTrack("video", screenTrack, displayStream);

    if (localVideoRef.current) {
      localVideoRef.current.srcObject = displayStream;
    }

    // Notify remote peer that a live video feed is active
    socketRef.current?.emit("media-state", {
      roomCode: roomCodeRef.current,
      cameraOn: true,
      micOn,
    });

    startCallsForParticipants(socketRef.current);
    setCallError("");
  } catch (error) {
    if (error.name !== "NotAllowedError") {
      console.error("Screen sharing failed:", error);
      setCallError(`Screen share failed: ${error.message}`);
    }
  }
};


  return (
    <div className="room-page">
      <header className="room-header">
        <div className="room-brand">
          <Brand />
          <span className="room-header-divider" />
          <div className="room-heading">
            <strong>Meeting room</strong>
            <span>Code <b>{roomCode}</b></span>
          </div>
        </div>
        <div className="meeting-status" role="status">
          <span className={`status-dot${socket ? "" : " status-dot-muted"}`} />
          {socket ? "Connected" : "Connecting"}
          <span className="meeting-participant-count">
            <span aria-hidden="true">◉</span> {participants.length}
          </span>
        </div>

        <button onClick={leaveRoom} className="button leave-button">
          <span aria-hidden="true">↗</span> Leave meeting
        </button>
      </header>

      <main className="room-content">
        <section className="video-section">
          <div className="meeting-stage-heading">
            <div>
              <span className="eyebrow">LIVE SESSION</span>
              <h1>Good conversations start here.</h1>
            </div>
            <span className="stage-secure"><span className="status-dot" /> Private room</span>
          </div>
          <div className="video-grid">
            <div className={`video-tile local-tile${cameraOn || screenSharing ? "" : " is-camera-off"}`}>
              {cameraOn || screenSharing ? (
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="local-video"
                />
              ) : (

                <div className="camera-off local-camera-off">
                  <span className="camera-off-avatar">{userName?.charAt(0)?.toUpperCase() || "Y"}</span>
                  <h2>Your camera is off</h2>
                  <p>Turn it on whenever you’re ready.</p>
                </div>
              )}
              <span className="video-label">
                <span className={`device-indicator${micOn ? " device-on" : ""}`} aria-hidden="true">
                  {micOn ? "♪" : "×"}
                </span>
                You {!micOn && <span className="video-muted-label">Microphone muted</span>}
              </span>
              <span className="video-self-tag">YOU</span>
            </div>

            {remotePeers.map((peer) => {
              const stats = peerStats[peer.socketId];
              const quality = stats?.quality || "fair";
              const rttLabel = Number.isFinite(stats?.rttMs)
                ? `${Math.round(stats.rttMs)}ms`
                : "--ms";
              const networkLabel = stats
                ? `Network ${quality}; RTT ${rttLabel}; packet loss ${stats.packetLossPct.toFixed(1)}%; jitter ${
                    Number.isFinite(stats.jitterMs) ? `${stats.jitterMs.toFixed(1)}ms` : "unavailable"
                  }`
                : "Network telemetry pending";

              return (
                <div
                  className={`video-tile remote-tile${peer.cameraOn ? "" : " is-camera-off"}`}
                  key={peer.socketId}
                >
                <video
                  ref={(element) => {
                    if (element && peer.stream && element.srcObject !== peer.stream) {
                      element.srcObject = peer.stream;
                    }
                  }}
                  autoPlay
                  playsInline
                  className={`remote-video${peer.cameraOn ? "" : " remote-video-hidden"}`}
                />
                <div
                  className={`network-indicator quality-${quality}`}
                  role="img"
                  aria-label={networkLabel}
                  title={networkLabel}
                >
                  <span className="network-quality-bars" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                  <span>{rttLabel}</span>
                </div>
                {!peer.cameraOn && (
                  <div className="camera-off remote-camera-off">
                    <span className="camera-off-avatar">
                      {peer.userName.charAt(0).toUpperCase()}
                    </span>
                    <h2>{peer.userName}</h2>
                    <p><span className="camera-status-mark" aria-hidden="true">◉</span> Camera off</p>
                  </div>
                )}
                <span className="video-label">
                  <span className={`device-indicator${peer.micOn ? " device-on" : ""}`} aria-hidden="true">
                    {peer.micOn ? "♪" : "×"}
                  </span>
                  {peer.userName}
                  {!peer.micOn && <span className="video-muted-label">Microphone muted</span>}
                </span>
                </div>
              );
            })}
          </div>

          {callError && <p className="error call-feedback" role="status">{callError}</p>}

          <div className="room-controls">
            <button
              className={`control-button${micOn ? "" : " control-button-off"}`}
              onClick={toggleMic}
              aria-label={micOn ? "Mute microphone" : "Unmute microphone"}
              title={micOn ? "Mute microphone" : "Unmute microphone"}
            >
              <span className="control-icon" aria-hidden="true">{micOn ? "♪" : "×"}</span>
              <span>{micOn ? "Mute" : "Unmute"}</span>
            </button>
            <button
              className={`control-button${cameraOn ? "" : " control-button-off"}`}
              onClick={toggleCamera}
              aria-label={cameraOn ? "Turn camera off" : "Turn camera on"}
              title={cameraOn ? "Turn camera off" : "Turn camera on"}
            >
              <span className="control-icon" aria-hidden="true">{cameraOn ? "▣" : "□"}</span>
              <span>{cameraOn ? "Stop video" : "Start video"}</span>
            </button>
            <button
              className={`control-button${screenSharing ? " control-button-active" : ""}`}
              onClick={toggleScreenShare}
              aria-label={screenSharing ? "Stop screen sharing" : "Share screen"}
              title={screenSharing ? "Stop screen sharing" : "Share screen"}
            >
              <span className="control-icon" aria-hidden="true">⊞</span>
              <span>{screenSharing ? "Stop share" : "Share screen"}</span>
            </button>
            <span className="controls-divider" />
            <button className="control-button control-button-leave" onClick={leaveRoom} aria-label="Leave meeting">
              <span className="control-icon" aria-hidden="true">↗</span>
              <span>Leave</span>
            </button>
          </div>
        </section>

        <aside className="room-sidebar">
          <section className="participants-panel">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">IN THIS ROOM</span>
                <h2>Participants</h2>
              </div>
              <span className="panel-count">{participants.length}</span>
            </div>

            <div className="participant-list">
              {participants.map((participant, index) => {
                const isSelf = participant.socketId === socket?.id;
                const peer = remotePeers.find((item) => item.socketId === participant.socketId);
                const isMicOn = isSelf ? micOn : peer?.micOn;
                const isCameraOn = isSelf ? cameraOn : peer?.cameraOn;
                return (
              <div className="participant" key={participant.socketId || index}>
                <span className="participant-avatar">
                  {participant.userName.charAt(0).toUpperCase()}
                </span>
                <span className="participant-name">{participant.userName}{isSelf && <small>You</small>}</span>
                <span className="participant-devices" aria-label={`${isMicOn ? "Microphone on" : "Microphone muted"}, ${isCameraOn ? "Camera on" : "Camera off"}`}>
                  {!isMicOn && <span className="device-status-off" title="Microphone muted">×</span>}
                  {!isCameraOn && <span className="device-status-off" title="Camera off">□</span>}
                </span>
              </div>
                );
              })}
              {participants.length === 0 && (
                <p className="panel-empty">Your room is ready when you are.</p>
              )}
            </div>
          </section>

          <section className="chat-panel">
            <div className="panel-heading chat-heading">
              <div>
                <span className="eyebrow">SAY HELLO</span>
                <h2>Room chat</h2>
              </div>
              <span className="chat-live-mark" aria-label="Room chat" />
            </div>

            <div className="chat-messages">
              {messages.length === 0 ? (
                <div className="chat-empty">
                  <span className="chat-empty-mark" aria-hidden="true">↗</span>
                  <p>Start the conversation</p>
                  <span>Messages for this room will appear here.</span>
                </div>
              ) : messages.map((chatMessage, index) => (
                <div className={`chat-message${chatMessage.userName === userName ? " chat-message-own" : ""}`} key={chatMessage._id || index}>
                  <div className="chat-message-meta">
                    <strong>{chatMessage.userName === userName ? "You" : chatMessage.userName}</strong>
                    {chatMessage.createdAt && (
                      <time dateTime={chatMessage.createdAt}>
                        {new Date(chatMessage.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                      </time>
                    )}
                  </div>
                  <p>{chatMessage.message}</p>
                </div>
              ))}
            </div>

            <form className="chat-input" onSubmit={sendMessage}>
              <input
                type="text"
                placeholder="Type a message..."
                aria-label="Type a chat message"
                value={message}
                onChange={(event) => setMessage(event.target.value)}
              />

              <button type="submit" className="chat-send" aria-label="Send message" disabled={!message.trim() || !socket}>
                <span aria-hidden="true">↑</span>
              </button>
            </form>
          </section>
        </aside>
      </main>
    </div>
  );
}

export default Room;
