import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import Brand from "../components/Brand";
import { API_URL } from "../services/api";

function Dashboard() {
  const navigate = useNavigate();
  const [rooms, setRooms] = useState([]);
  const [roomName, setRoomName] = useState("");
  const [roomCode, setRoomCode] = useState("");
  const [error, setError] = useState("");
  const [roomsLoading, setRoomsLoading] = useState(true);
  const [creatingRoom, setCreatingRoom] = useState(false);
  const [joiningRoom, setJoiningRoom] = useState(false);

  const user = JSON.parse(localStorage.getItem("user"));
  const token = localStorage.getItem("token");

  const fetchRooms = useCallback(async () => {
    try {
      const response = await axios.get(
        `${API_URL}/api/rooms`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      setRooms(response.data.rooms || []);
    } catch (error) {
      setError(
        error.response?.data?.message || "Failed to load rooms"
      );
    } finally {
      setRoomsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (!token) {
      navigate("/login");
      return;
    }

    void Promise.resolve().then(fetchRooms);
  }, [fetchRooms, navigate, token]);

  const createRoom = async (e) => {
    e.preventDefault();
    setError("");
    setCreatingRoom(true);

    try {
      const response = await axios.post(
        `${API_URL}/api/rooms`,
        {
          name: roomName,
        },
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const room = response.data.room;

      setRoomName("");
      navigate(`/room/${room.roomCode}`);
    } catch (error) {
      setError(
        error.response?.data?.message || "Failed to create room"
      );
    } finally {
      setCreatingRoom(false);
    }
  };

const joinRoom = async (e) => {
  e.preventDefault();
  setError("");
  setJoiningRoom(true);

  try {
    await axios.post(
      `${API_URL}/api/rooms/join`,
      {
        roomCode,
      },
      {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );

    navigate(`/room/${roomCode}`);
  } catch (error) {
    setError(
      error.response?.data?.message || "Failed to join room"
    );
  } finally {
    setJoiningRoom(false);
  }
};

  const logout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    navigate("/login");
  };

  return (
    <div className="dashboard-page">
      <header className="dashboard-header">
        <Brand />
        <div className="dashboard-account">
          <span className="account-avatar" aria-hidden="true">
            {user?.name?.charAt(0)?.toUpperCase() || "U"}
          </span>
          <span className="account-name">{user?.name || "Your account"}</span>
          <button className="button button-quiet" onClick={logout}>Log out</button>
        </div>
      </header>

      <main className="dashboard-content">
        <section className="dashboard-hero">
          <div className="hero-copy">
            <span className="eyebrow"><span className="status-dot" /> YOUR COLLABORATION SPACE</span>
            <h1>Your space<br />to <span>connect.</span></h1>
            <p>Bring your people together. Start a room or join a conversation already in progress.</p>
          </div>
          <div className="hero-orbit" aria-hidden="true">
            <div className="orbit orbit-one" />
            <div className="orbit orbit-two" />
            <div className="orbit-core"><Brand compact /></div>
            <span className="orbit-node node-one" />
            <span className="orbit-node node-two" />
            <span className="orbit-node node-three" />
          </div>
        </section>

        {error && <p className="error feedback-banner" role="alert">{error}</p>}

        <div className="room-actions">
          <section className="room-card create-card">
            <div className="card-heading">
              <span className="action-icon action-icon-primary" aria-hidden="true">＋</span>
              <div>
                <span className="eyebrow">START SOMETHING NEW</span>
                <h2>Create a room</h2>
              </div>
            </div>
            <p className="card-description">A private space for your next conversation.</p>
            <form onSubmit={createRoom}>
              <label htmlFor="room-name">Room name</label>
              <input
                id="room-name"
                type="text"
                placeholder="e.g. Product sync"
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                required
              />

              <button className="button button-primary" type="submit" disabled={creatingRoom}>
                {creatingRoom ? "Creating..." : "Create room"} <span aria-hidden="true">→</span>
              </button>
            </form>
          </section>

          <section className="room-card join-card">
            <div className="card-heading">
              <span className="action-icon action-icon-secondary" aria-hidden="true">↗</span>
              <div>
                <span className="eyebrow">PICK UP THE CONVERSATION</span>
                <h2>Join a room</h2>
              </div>
            </div>
            <p className="card-description">Have an invite code? Enter it to join your team.</p>
            <form onSubmit={joinRoom}>
              <label htmlFor="room-code">Room code</label>
              <input
                id="room-code"
                type="text"
                placeholder="Enter room code"
                value={roomCode}
                onChange={(e) =>
                  setRoomCode(e.target.value.toUpperCase())
                }
                required
              />

              <button className="button button-secondary" type="submit" disabled={joiningRoom}>
                {joiningRoom ? "Joining..." : "Join room"} <span aria-hidden="true">→</span>
              </button>
            </form>
          </section>
        </div>

        <section className="rooms-section">
          <div className="section-heading">
            <div>
              <span className="eyebrow">YOUR WORKSPACE</span>
              <h2>Your rooms</h2>
            </div>
            {!roomsLoading && rooms.length > 0 && (
              <span className="room-count">{rooms.length} {rooms.length === 1 ? "room" : "rooms"}</span>
            )}
          </div>

          {roomsLoading ? (
            <div className="room-skeleton" role="status" aria-label="Loading rooms">
              <span /><span /><span />
            </div>
          ) : rooms.length === 0 ? (
            <div className="empty-state">
              <span className="empty-state-mark" aria-hidden="true">⌁</span>
              <h3>Your next great conversation starts here.</h3>
              <p>Create a room or join one with an invite code to get started.</p>
            </div>
          ) : (
            rooms.map((room) => (
              <div className="room-list-item" key={room._id}>
                <span className="room-card-mark" aria-hidden="true">⌁</span>
                <div className="room-list-details">
                  <strong>{room.name}</strong>
                  <p><span className="room-code-label">CODE</span> {room.roomCode}</p>
                </div>

                <button
                  className="button button-quiet"
                  onClick={() =>
                    navigate(`/room/${room.roomCode}`)
                  }
                >
                  Open room <span aria-hidden="true">→</span>
                </button>
              </div>
            ))
          )}
        </section>
      </main>
    </div>
  );
}

export default Dashboard;